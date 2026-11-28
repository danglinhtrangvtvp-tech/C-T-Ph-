// Mỗi phòng chơi là một Durable Object: giữ kết nối của mọi người trong phòng,
// làm trọng tài (chạy bộ luật) và lưu ván vào bộ nhớ SQLite của Cloudflare.
import { DurableObject } from "cloudflare:workers";
import { createGame, joinLobby, applyAction, tick, publicView, playerIdForToken, GameError } from "./engine.js";

const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const IDLE_DELETE_MS = 14 * 24 * 3600 * 1000; // phòng bỏ trống 14 ngày thì tự xóa

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.game = null;
    // Trả lời "ping" mà không cần đánh thức phòng (không tốn hạn mức).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.game = (await ctx.storage.get("game")) || null;
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/create") {
      if (this.game) return new Response("exists", { status: 409 });
      this.game = createGame(url.searchParams.get("code") || "", Date.now());
      await this.save();
      return Response.json({ ok: true });
    }
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Cần kết nối WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid: null, token: null });
    if (!this.game) {
      server.send(JSON.stringify({ type: "fatal", msg: "Phòng không tồn tại hoặc đã bị xóa. Kiểm tra lại mã phòng." }));
      server.close(4404, "not found");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 8000 || !this.game) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() || {};
    const now = Date.now();

    if (m.type === "hello") {
      const token = String(m.token || "").slice(0, 80);
      if (token.length < 16) return this.send(ws, { type: "error", msg: "Phiên không hợp lệ, hãy tải lại trang." });
      let pid = playerIdForToken(this.game, token);
      let changed = false;
      if (!pid && this.game.phase === "lobby" && m.join) {
        ({ pid, changed } = this.tryJoin(ws, token, m.name));
      }
      ws.serializeAttachment({ pid, token });
      if (changed) await this.save();
      this.broadcast();
      return;
    }

    if (m.type === "join") {
      if (att.pid || !att.token) return;
      if (this.game.phase !== "lobby") return this.send(ws, { type: "error", msg: "Ván đang chơi, hãy chờ ván sau." });
      const { pid, changed } = this.tryJoin(ws, att.token, m.name);
      ws.serializeAttachment({ pid, token: att.token });
      if (changed) await this.save();
      this.broadcast();
      return;
    }

    if (m.type === "act") {
      const draft = structuredClone(this.game);
      tick(draft, rnd, now);
      try {
        applyAction(draft, att.pid, m.action, rnd, now);
      } catch (e) {
        if (e instanceof GameError) return this.send(ws, { type: "error", msg: e.message });
        console.error("Lỗi xử lý", JSON.stringify(m.action), e && e.stack);
        return this.send(ws, { type: "error", msg: "Máy chủ gặp lỗi khi xử lý thao tác này." });
      }
      this.game = draft;
      await this.save();
      this.broadcast();
    }
  }

  tryJoin(ws, token, name) {
    const draft = structuredClone(this.game);
    try {
      const pid = joinLobby(draft, token, name);
      this.game = draft;
      return { pid, changed: true };
    } catch (e) {
      this.send(ws, { type: "error", msg: e instanceof GameError ? e.message : "Không vào được phòng." });
      return { pid: null, changed: false };
    }
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 ? 1000 : code, "bye"); } catch {}
    this.broadcast(ws);
  }

  async webSocketError(ws) {
    this.broadcast(ws);
  }

  async alarm() {
    if (!this.game) return;
    const now = Date.now();
    const draft = structuredClone(this.game);
    if (tick(draft, rnd, now)) {
      this.game = draft;
      await this.save();
      this.broadcast();
      return;
    }
    if (!this.game.auction && now - (this.game.updatedAt || 0) > IDLE_DELETE_MS && this.ctx.getWebSockets().length === 0) {
      await this.ctx.storage.deleteAll();
      this.game = null;
      return;
    }
    await this.scheduleAlarm();
  }

  async save() {
    this.game.updatedAt = Date.now();
    await this.ctx.storage.put("game", this.game);
    await this.scheduleAlarm();
  }

  async scheduleAlarm() {
    const when = this.game.auction ? this.game.auction.endsAt + 50 : (this.game.updatedAt || Date.now()) + IDLE_DELETE_MS;
    await this.ctx.storage.setAlarm(when);
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch {}
  }

  broadcast(exclude) {
    if (!this.game) return;
    const sockets = this.ctx.getWebSockets().filter((w) => w !== exclude);
    const online = new Set();
    for (const w of sockets) {
      const a = w.deserializeAttachment();
      if (a?.pid) online.add(a.pid);
    }
    const view = publicView(this.game);
    view.online = [...online];
    view.serverNow = Date.now();
    const json = JSON.stringify(view);
    for (const w of sockets) {
      const a = w.deserializeAttachment() || {};
      if (a.pid && !this.game.players.some((p) => p.id === a.pid)) {
        a.pid = null;
        w.serializeAttachment(a);
        this.send(w, { type: "kicked" });
      }
      try { w.send(`{"type":"state","you":${JSON.stringify(a.pid || null)},"state":${json}}`); } catch {}
    }
  }
}
