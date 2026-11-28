// Giao diện Cờ Tỷ Phú. Máy chủ quyết định mọi luật; trang này chỉ hiển thị và gửi thao tác.
import {
  BOARD, GROUPS, GROUP_MEMBERS, BUYABLE, STATION_RENT, COLORS, COLOR_NAMES, fmt,
  JAIL_FINE, AUCTION_START, AUCTION_STEP, MIN_PLAYERS, MAX_PLAYERS,
} from "./data.js";

// ---------- Tiện ích ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mem = {};
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch { delete mem[k]; } },
};
const tokenKey = (code) => `cotyphu:token:${code}`;
function getToken(code) {
  let t = store.get(tokenKey(code));
  if (!t) {
    t = (crypto.randomUUID ? crypto.randomUUID() + crypto.randomUUID() : String(Math.random()).slice(2) + Date.now() + String(Math.random()).slice(2)).replace(/-/g, "");
    store.set(tokenKey(code), t);
  }
  return t;
}
const myName = () => store.get("cotyphu:name") || "";
const inviteUrl = (code) => `${location.origin}${location.pathname}?room=${code}`;
const ceil10 = (x) => Math.ceil(x / 10) * 10;
const mortgageValue = (i) => BOARD[i].price / 2;
const unmortgageCost = (i) => ceil10(mortgageValue(i) * 1.1);
const transferFee = (i) => ceil10(mortgageValue(i) * 0.1);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function parseMoney(str) {
  const s = String(str || "").trim().toLowerCase().replace(/\s+/g, "").replace(",", ".");
  if (!s) return 0;
  const m = s.match(/^(\d+(?:\.\d+)?)(m|k|tr|triệu|nghìn|ngàn)?$/);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  const unit = m[2] || "k";
  const k = ["m", "tr", "triệu"].includes(unit) ? n * 1000 : n;
  return Math.round(k);
}

// ---------- Khung cảnh trời mây (vẽ bằng SVG, không dùng ảnh) ----------
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Dải mây: các cụm tròn tô chuyển màu trắng → hồng → tím, có bóng phía dưới.
function cloudSVG({ seed = 1, n = 16, w = 1200, h = 360, rMin = 70, rMax = 150, cls = "" } = {}) {
  const r = seeded(seed), id = "cg" + seed;
  let shadow = "", body = "", hi = "";
  for (let k = 0; k < n; k++) {
    const cx = (k / (n - 1)) * w + (r() - 0.5) * 60;
    const rad = rMin + r() * (rMax - rMin);
    const cy = h - rad * (0.35 + r() * 0.35);
    shadow += `<circle cx="${cx.toFixed(0)}" cy="${(cy + 14).toFixed(0)}" r="${rad.toFixed(0)}"/>`;
    body += `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${rad.toFixed(0)}" fill="url(#${id})"/>`;
    if (r() > 0.45) hi += `<circle cx="${(cx - rad * 0.3).toFixed(0)}" cy="${(cy - rad * 0.45).toFixed(0)}" r="${(rad * 0.28).toFixed(0)}"/>`;
  }
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#ffe6f2"/><stop offset=".85" stop-color="#f1d4f0"/><stop offset="1" stop-color="#ddc8f7"/>
    </linearGradient></defs>
    <g fill="#cdb4ee" opacity=".55">${shadow}</g>
    <g>${body}</g>
    <rect x="0" y="${h - 40}" width="${w}" height="40" fill="#e9d6f7"/>
    <g fill="#ffffff" opacity=".75">${hi}</g>
  </svg>`;
}
function starSVG(cls, delay) {
  return `<svg class="star ${cls}" style="animation-delay:${delay}s" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2 L25 14 L38 15 L28 24 L31 37 L20 30 L9 37 L12 24 L2 15 L15 14 Z" fill="#ffe07a" stroke="#f3b63c" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
}
function castleSVG(cls) {
  return `<svg class="castle ${cls}" viewBox="0 0 220 200" aria-hidden="true">
    <path d="M30 120 Q110 210 190 120 Z" fill="#e7c9e8"/>
    <path d="M40 120 Q110 175 180 120 Z" fill="#d9b8e6"/>
    <g fill="#f9dbea" stroke="#e9b7d1" stroke-width="2">
      <rect x="60" y="70" width="100" height="50"/>
      <rect x="50" y="45" width="22" height="75"/><rect x="148" y="45" width="22" height="75"/><rect x="98" y="30" width="24" height="90"/>
    </g>
    <g fill="#f3a9c9"><path d="M47 47 L61 18 L75 47Z"/><path d="M145 47 L159 18 L173 47Z"/><path d="M95 32 L110 2 L125 32Z"/></g>
    <rect x="102" y="92" width="16" height="28" rx="8" fill="#e9b7d1"/>
  </svg>`;
}
function sceneHTML() {
  return `
    ${castleSVG("c1")}${castleSVG("c2")}${castleSVG("c3")}
    <div class="band back">${cloudSVG({ seed: 7, n: 18, h: 260, rMin: 50, rMax: 110 })}</div>
    <div class="band mid">${cloudSVG({ seed: 21, n: 14, h: 320, rMin: 70, rMax: 140 })}</div>
    <div class="band front">${cloudSVG({ seed: 42, n: 12, h: 380, rMin: 90, rMax: 170 })}</div>
    ${starSVG("s1", 0)}${starSVG("s2", 1.2)}${starSVG("s3", .6)}${starSVG("s4", 2)}${starSVG("s5", 1.6)}${starSVG("s6", .3)}
    <i class="spark k1"></i><i class="spark k2"></i><i class="spark k3"></i><i class="spark k4"></i><i class="spark k5"></i>`;
}

// ---------- Trạng thái trang ----------
const S = {
  code: null, ws: null, you: null, g: null,
  connected: false, retry: 0, retryTimer: null, fatal: false, leaving: false, selfLeave: false,
  tab: "players", sheet: null, clockOffset: 0,
  seenCard: null, seenRoll: null, cardShowUntil: 0, prevTurnPid: null,
  homeMsg: "", prefill: "",
};

const me = () => S.g?.players.find((p) => p.id === S.you) || null;
const pl = (id) => S.g?.players.find((p) => p.id === id);
const pcolor = (p) => COLORS[p?.color] ?? "#888";
const now = () => Date.now() + S.clockOffset;

function send(obj) {
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj));
  else toast("Mất kết nối, đang thử kết nối lại…", "err");
}
const act = (action) => send({ type: "act", action });

function toast(msg, kind = "") {
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = msg;
  $("#toast-root").appendChild(el);
  setTimeout(() => el.remove(), kind === "err" ? 4200 : 3000);
}

// ---------- Kết nối ----------
function connect(code) {
  clearTimeout(S.retryTimer);
  S.code = code; S.fatal = false; S.leaving = false;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/ws/${code}`);
  S.ws = ws;
  ws.onopen = () => {
    S.connected = true; S.retry = 0;
    ws.send(JSON.stringify({ type: "hello", token: getToken(code), name: myName(), join: true }));
    render();
  };
  ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    if (S.ws !== ws) return;
    S.connected = false;
    if (S.fatal || S.leaving) return;
    const delay = Math.min(8000, 1000 * 2 ** S.retry++);
    S.retryTimer = setTimeout(() => connect(code), delay);
    render();
  };
}
setInterval(() => { if (S.ws && S.ws.readyState === 1) S.ws.send("ping"); }, 25000);

function goHome(msg) {
  S.leaving = true;
  try { S.ws?.close(); } catch {}
  S.ws = null; S.g = null; S.you = null; S.code = null; S.sheet = null;
  S.homeMsg = msg || "";
  S.prefill = "";
  history.replaceState(null, "", location.pathname);
  closeSheet();
  render();
}

function onMessage(m) {
  if (m.type === "state") {
    const prev = S.g;
    S.g = m.state; S.you = m.you;
    S.clockOffset = m.state.serverNow - Date.now();
    if (!location.search.includes(S.code)) history.replaceState(null, "", `?room=${S.code}`);
    react(prev);
    render();
  } else if (m.type === "error") {
    toast(m.msg, "err");
  } else if (m.type === "fatal") {
    S.fatal = true;
    store.del(tokenKey(S.code));
    goHome(m.msg);
  } else if (m.type === "kicked") {
    store.del(tokenKey(S.code));
    goHome(S.selfLeave ? "" : "Chủ phòng đã mời bạn ra khỏi phòng.");
    S.selfLeave = false;
  }
}

// Phản ứng với sự kiện mới: thẻ bài, xúc xắc, tới lượt mình.
function react(prev) {
  const g = S.g;
  if (!prev) { S.seenCard = g.lastCard?.seq ?? null; S.seenRoll = g.lastRoll?.seq ?? null; S.prevTurnPid = g.turn?.pid; return; }
  if (g.lastCard && g.lastCard.seq !== S.seenCard) {
    S.seenCard = g.lastCard.seq;
    S.cardShowUntil = Date.now() + 6000;
    setTimeout(renderCardPop, 6100);
  }
  if (g.lastRoll && g.lastRoll.seq !== S.seenRoll) {
    S.seenRoll = g.lastRoll.seq;
    S.animateDice = true;
  }
  const t = g.turn?.pid;
  if (t && t !== S.prevTurnPid && t === S.you) {
    toast("Tới lượt bạn!", "gold");
    try { navigator.vibrate?.(120); } catch {}
  }
  S.prevTurnPid = t;
  const mine = g.trades.filter((x) => x.to === S.you).map((x) => x.id);
  const prevMine = prev.trades.filter((x) => x.to === S.you).map((x) => x.id);
  if (mine.some((id) => !prevMine.includes(id))) toast("Bạn có đề nghị giao dịch mới.", "gold");
  if (g.phase === "ended" && prev.phase !== "ended") openSheet({ kind: "over" });
}

// ---------- Vẽ giao diện ----------
function render() {
  const screen = !S.g ? "home" : S.g.phase === "lobby" ? "lobby" : "game";
  if (screen !== S.screen) { S.screen = screen; window.scrollTo(0, 0); }
  const keep = captureFocus();
  if (!S.g) renderHome();
  else if (S.g.phase === "lobby") renderLobby();
  else renderGame();
  restoreFocus(keep);
  document.title = S.g && S.g.turn?.pid === S.you && S.g.phase === "playing" ? "● Tới lượt bạn – Cờ Tỷ Phú" : "Cờ Tỷ Phú – chơi cùng bạn bè";
}

function captureFocus() {
  const a = document.activeElement;
  if (!a || !a.id || !["INPUT", "SELECT", "TEXTAREA"].includes(a.tagName)) return null;
  return { id: a.id, value: a.value, start: a.selectionStart, end: a.selectionEnd };
}
function restoreFocus(k) {
  if (!k) return;
  const el = document.getElementById(k.id);
  if (!el) return;
  el.value = k.value;
  el.focus();
  try { el.setSelectionRange(k.start, k.end); } catch {}
}

// ----- Trang chủ -----
function renderHome() {
  const params = new URLSearchParams(location.search);
  const code = (S.prefill || params.get("room") || "").toUpperCase();
  const connecting = S.code && !S.g;
  $("#app").innerHTML = `
  <main class="home">
    <div class="home-card">
      <div class="hero-dice" aria-hidden="true">${cubeHTML(false)}${cubeHTML(false)}</div>
      <h1 class="title">Cờ Tỷ Phú</h1>
      <p class="lead">Luật Ultimate Banking, bàn cờ là các địa danh nổi tiếng thế giới. Tạo phòng, gửi link cho bạn bè, chơi ngay trên điện thoại.</p>
      ${S.homeMsg ? `<div class="home-msg">${esc(S.homeMsg)}</div>` : ""}
      <div class="home-box">
      ${connecting ? `<p style="margin:0;text-align:center">Đang vào phòng <b class="num">${esc(S.code)}</b>…</p>` : `
      <div class="field">
        <label for="name">Tên của bạn</label>
        <input class="input" id="name" maxlength="16" autocomplete="nickname" placeholder="vd: Mạnh" value="${esc(myName())}" />
      </div>
      ${code ? `
        <button class="btn btn-primary" id="join-prefill">Vào phòng ${esc(code)}</button>
        <div class="or">hoặc</div>
        <button class="btn" id="create">Tạo phòng mới</button>
      ` : `
        <button class="btn btn-primary" id="create">Tạo phòng mới</button>
        <div class="or">hoặc vào phòng của bạn bè</div>
        <div class="join-row">
          <input class="input input-code" id="code" maxlength="6" placeholder="MÃ PHÒNG" autocapitalize="characters" autocomplete="off" />
          <button class="btn" id="join">Vào</button>
        </div>
      `}`}
      </div>
    </div>
  </main>`;
  document.querySelectorAll(".hero-dice .cube").forEach((c, k) => {
    const [rx, ry] = FACE_SHOW[k ? 3 : 5];
    c.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
  });
  if (connecting) return;
  const saveName = () => {
    const n = $("#name").value.trim();
    if (!n) { toast("Nhập tên của bạn trước đã.", "err"); $("#name").focus(); return false; }
    store.set("cotyphu:name", n.slice(0, 16));
    return true;
  };
  $("#create").onclick = async () => {
    if (!saveName()) return;
    $("#create").disabled = true;
    try {
      const r = await fetch("/api/new", { method: "POST" });
      const j = await r.json();
      if (!j.code) throw new Error(j.error || "Không tạo được phòng.");
      S.homeMsg = ""; S.prefill = "";
      connect(j.code); render();
    } catch (e) {
      toast(e.message || "Không tạo được phòng.", "err");
      $("#create").disabled = false;
    }
  };
  const joinCode = (c) => {
    if (!saveName()) return;
    c = (c || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) { toast("Mã phòng gồm 6 ký tự.", "err"); return; }
    S.homeMsg = ""; S.prefill = "";
    connect(c); render();
  };
  if ($("#join-prefill")) $("#join-prefill").onclick = () => joinCode(code);
  if ($("#join")) {
    $("#join").onclick = () => joinCode($("#code").value);
    $("#code").onkeydown = (e) => { if (e.key === "Enter") joinCode($("#code").value); };
  }
}

// ----- Phòng chờ -----
function renderLobby() {
  const g = S.g, p = me(), host = g.hostId === S.you;
  const online = new Set(g.online);
  const used = new Set(g.players.map((x) => x.color));
  const modes = [
    ["networth", "Tổng tài sản", "Khi có người phá sản, ván kết thúc. Ai có tiền + giá trị đất + nhà cao nhất thì thắng."],
    ["cash", "Chỉ tiền mặt", "Khi có người phá sản, ván kết thúc. Ai có số dư tài khoản cao nhất thì thắng."],
    ["last", "Chơi tới người cuối cùng", "Phá sản thì bị loại, ván chơi tới khi chỉ còn một người."],
  ];
  $("#app").innerHTML = `
  <main class="lobby">
    <div class="lobby-head">
      <div><div class="muted" style="font-size:13px">Phòng chờ</div><h1>Mã phòng</h1></div>
      <div class="room-code">${esc(g.code)}</div>
    </div>
    ${!S.connected ? `<p class="conn">Đang kết nối lại…</p>` : ""}

    <section class="panel">
      <h2>Mời bạn bè</h2>
      <div class="invite-link">${esc(inviteUrl(g.code))}</div>
      <div class="btn-row">
        <button class="btn" id="copy">Sao chép link</button>
        ${navigator.share ? `<button class="btn" id="share">Chia sẻ…</button>` : ""}
      </div>
    </section>

    <section class="panel">
      <h2>Người chơi (${g.players.length}/${MAX_PLAYERS})</h2>
      <ul class="plist">
        ${g.players.map((x) => `
          <li>
            <span class="kchip">${knightSVG(pcolor(x), "knight mini")}</span>
            <span class="pname">${esc(x.name)}${x.id === S.you ? " (bạn)" : ""}</span>
            ${x.id === g.hostId ? `<span class="tag tag-gold">Chủ phòng</span>` : ""}
            <span class="dot ${online.has(x.id) ? "on" : ""}" title="${online.has(x.id) ? "Đang online" : "Mất kết nối"}"></span>
            ${host && x.id !== S.you ? `<button class="btn btn-sm" data-kick="${esc(x.id)}">Mời ra</button>` : ""}
          </li>`).join("")}
      </ul>
      ${!p ? `<div style="margin-top:12px"><button class="btn btn-primary" id="joingame" ${g.players.length >= MAX_PLAYERS ? "disabled" : ""}>Vào chơi</button></div>` : ""}
    </section>

    ${p ? `
    <section class="panel">
      <h2>Bạn</h2>
      <div class="field" style="margin-bottom:12px">
        <div class="join-row">
          <input class="input" id="myname" maxlength="16" value="${esc(p.name)}" style="border-color:var(--line)" aria-label="Tên của bạn" />
          <button class="btn" id="rename">Đổi tên</button>
        </div>
      </div>
      <p class="muted" style="margin:0 0 8px;font-size:13px">Chọn quân mã của bạn</p><div class="colors" role="group" aria-label="Màu quân mã">
        ${COLORS.map((c, i) => `<button class="color-btn" data-color="${i}" aria-label="${COLOR_NAMES[i]}" title="${COLOR_NAMES[i]}" aria-pressed="${p.color === i}" ${used.has(i) && p.color !== i ? "disabled" : ""}>${knightSVG(c)}</button>`).join("")}
      </div>
    </section>` : ""}

    <section class="panel">
      <h2>Cài đặt ván${host ? "" : " (chủ phòng chọn)"}</h2>
      <label class="switch">
        <span><b>Xúc xắc tốc độ</b><br><small class="muted">Thêm xúc xắc đỏ cho ván nhanh hơn, mỗi người được thêm 1M.</small></span>
        <input type="checkbox" id="speed" ${g.settings.speedDie ? "checked" : ""} ${host ? "" : "disabled"} />
      </label>
      ${modes.map(([v, t, d]) => `
        <label class="opt">
          <input type="radio" name="mode" value="${v}" ${g.settings.winMode === v ? "checked" : ""} ${host ? "" : "disabled"} />
          <span><b>${t}</b><small>${d}</small></span>
        </label>`).join("")}
    </section>

    <div class="lobby-actions">
      ${host
        ? `<button class="btn btn-primary" id="start" ${g.players.length < MIN_PLAYERS ? "disabled" : ""}>${g.players.length < MIN_PLAYERS ? "Cần ít nhất 2 người để bắt đầu" : `Bắt đầu ván (${g.players.length} người)`}</button>`
        : `<p style="text-align:center;color:var(--muted);margin:4px 0">Chờ chủ phòng bắt đầu ván…</p>`}
      <button class="btn btn-ghost" id="leave">Rời phòng</button>
    </div>
  </main>`;

  $("#copy").onclick = () => copyInvite();
  if ($("#share")) $("#share").onclick = () => navigator.share({ title: "Cờ Tỷ Phú", text: `Vào chơi Cờ Tỷ Phú với mình! Mã phòng ${g.code}`, url: inviteUrl(g.code) }).catch(() => {});
  document.querySelectorAll("[data-kick]").forEach((b) => (b.onclick = () => {
    const x = pl(b.dataset.kick);
    confirmSheet(`Mời ${x?.name} ra khỏi phòng?`, "Mời ra", () => act({ type: "kick", target: b.dataset.kick }));
  }));
  if ($("#joingame")) $("#joingame").onclick = () => send({ type: "join", name: myName() || "Người chơi" });
  if ($("#rename")) {
    const doRename = () => { const n = $("#myname").value.trim(); if (n) { store.set("cotyphu:name", n); act({ type: "setName", name: n }); } };
    $("#rename").onclick = doRename;
    $("#myname").onkeydown = (e) => { if (e.key === "Enter") doRename(); };
  }
  document.querySelectorAll("[data-color]").forEach((b) => (b.onclick = () => act({ type: "setColor", color: Number(b.dataset.color) })));
  $("#speed").onchange = (e) => act({ type: "settings", speedDie: e.target.checked });
  document.querySelectorAll("input[name=mode]").forEach((r) => (r.onchange = () => act({ type: "settings", winMode: r.value })));
  if ($("#start")) $("#start").onclick = () => act({ type: "start" });
  $("#leave").onclick = () => {
    if (!p) { store.del(tokenKey(g.code)); goHome(); return; }
    confirmSheet("Rời phòng chờ?", "Rời phòng", () => { S.selfLeave = true; act({ type: "leave" }); });
  };
}

async function copyInvite() {
  const url = inviteUrl(S.g.code);
  try { await navigator.clipboard.writeText(url); toast("Đã sao chép link mời."); }
  catch { prompt("Sao chép link này gửi cho bạn bè:", url); }
}

// ----- Màn chơi -----
const EDGE = 1.45, UNITS = 2 * EDGE + 9; // kích thước ô góc so với ô thường

function cellPos(i) {
  if (i === 0) return { r: 11, c: 11, side: "bottom", corner: true };
  if (i < 10) return { r: 11, c: 11 - i, side: "bottom" };
  if (i === 10) return { r: 11, c: 1, side: "bottom", corner: true };
  if (i < 20) return { r: 21 - i, c: 1, side: "left" };
  if (i === 20) return { r: 1, c: 1, side: "top", corner: true };
  if (i < 30) return { r: 1, c: i - 19, side: "top" };
  if (i === 30) return { r: 1, c: 11, side: "top", corner: true };
  return { r: i - 29, c: 11, side: "right" };
}
function axis(n) {
  if (n === 1) return [0, (EDGE / UNITS) * 100];
  if (n === 11) return [((UNITS - EDGE) / UNITS) * 100, (EDGE / UNITS) * 100];
  return [((EDGE + n - 2) / UNITS) * 100, 100 / UNITS];
}
function cellBox(i) {
  const p = cellPos(i);
  const [x, w] = axis(p.c), [y, h] = axis(p.r);
  return { x: x + w / 2, y: y + h / 2, w, h, side: p.side, corner: p.corner };
}

const ICON = { go: "🏁", chest: "🎁", chance: "❓", tax: "💸", station: "✈️", parking: "🅿️", gotojail: "👮", jail: "" };

// Quân mã (vẽ tay, không dùng font) – thân, bờm, mõm, đế
function knightSVG(color, cls = "knight") {
  const dark = color.toUpperCase() === "#2E2A33";
  const stroke = dark ? "#0E0C10" : "#3D2433";
  const eye = dark ? "#FFFFFF" : "#3D2433";
  return `<svg class="${cls}" viewBox="0 0 64 80" aria-hidden="true">
    <ellipse cx="32" cy="74" rx="21" ry="5" fill="${stroke}" opacity=".18"/>
    <path d="M13 72 h38 a3 3 0 0 0 3-3 v-3 a3 3 0 0 0-3-3 h-38 a3 3 0 0 0-3 3 v3 a3 3 0 0 0 3 3z" fill="${color}" stroke="${stroke}" stroke-width="2.4"/>
    <path d="M17 63 h30 c1-5 0-9-2-12 c-1-2 0-4 1-6 c3-6 4-13 2-20 c-3-10-11-16-20-17 l-2-6 l-4 7 l-2-4 l-3 8 c-6 4-10 10-12 17 c-1 3 1 5 3 6 l3 1 c2 1 5 0 7-2 l3-3 c2 1 3 3 2 6 c-2 4-6 7-7 12 c-1 4 0 8 1 13z" fill="${color}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M36 14 c6 3 10 9 10 17" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" opacity=".55"/>
    <circle cx="26" cy="24" r="2.4" fill="${eye}"/>
    <path d="M12 39 c2 0 4-1 5-2" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}
function houseSVG() {
  return `<svg class="bld" viewBox="0 0 40 44" aria-hidden="true">
    <path d="M6 20 L20 6 L34 20 V40 H6 Z" fill="#46B26C" stroke="#1F5A33" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M3 22 L20 4 L37 22" fill="none" stroke="#1F5A33" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M20 6 L34 20 V40 H20 Z" fill="#2F8F52" opacity=".55"/>
    <rect x="11" y="27" width="7" height="13" rx="1" fill="#FFFFFF" stroke="#1F5A33" stroke-width="1.6"/>
  </svg>`;
}
function hotelSVG() {
  return `<svg class="bld hotel" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 18 L32 4 L60 18 V48 H4 Z" fill="#E8474F" stroke="#7A1D22" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M32 4 L60 18 V48 H32 Z" fill="#B92F37" opacity=".55"/>
    <g fill="#FFF3F5" stroke="#7A1D22" stroke-width="1.4">
      <rect x="10" y="23" width="7" height="7" rx="1"/><rect x="21" y="23" width="7" height="7" rx="1"/><rect x="36" y="23" width="7" height="7" rx="1"/><rect x="47" y="23" width="7" height="7" rx="1"/>
      <rect x="26" y="34" width="12" height="14" rx="1"/>
    </g>
  </svg>`;
}

const view3d = () => store.get("cotyphu:view") !== "2d";

function ensureGameShell() {
  if ($("#board")) return;
  let cells = "";
  for (let i = 0; i < 40; i++) {
    const p = cellPos(i);
    cells += `<button class="cell side-${p.side}${p.corner ? " corner" : ""}${BOARD[i].type === "prop" ? " prop" : ""}" id="c${i}" data-cell="${i}" style="grid-row:${p.r};grid-column:${p.c}" aria-label="${esc(BOARD[i].name)}"></button>`;
  }
  $("#app").innerHTML = `
  <div class="game">
    <header class="topbar" id="topbar"></header>
    <div class="layout">
      <section class="stage ${view3d() ? "is-3d" : "is-2d"}" id="stage" aria-label="Bàn cờ">
        <div class="cushion" aria-hidden="true">${cloudSVG({ seed: 5, n: 11, w: 1000, h: 300, rMin: 70, rMax: 130 })}</div>
        <div class="board-shadow" aria-hidden="true"></div>
        <div class="board-float">
          <div class="board" id="board">
            <div class="slab s3"></div><div class="slab s2"></div><div class="slab s1"></div>
            <div class="grid" id="grid">${cells}
              <div class="bfield">
                <div class="logo"><span>CỜ TỶ PHÚ</span></div>
                <div class="deck-stack chance"><b>?</b><small>Cơ Hội</small></div>
                <div class="deck-stack chest"><b>🎁</b><small>Khí Vận</small></div>
              </div>
            </div>
            <div class="pieces" id="pieces"><div id="blds"></div><div id="toks"></div></div>
          </div>
        </div>
        <div class="hud" id="hud"></div>
        <div class="cardpop-root" id="cardpop"></div>
      </section>
      <aside class="side" id="side">
        <div class="dock" id="dock"></div>
        <nav class="tabs" role="tablist" id="tabs"></nav>
        <div class="tabbody" id="tabbody"></div>
      </aside>
    </div>
  </div>`;
  for (const k of Object.keys(TOK)) delete TOK[k];
  S.diceShown = null;
  $("#grid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cell]");
    if (!b) return;
    const i = Number(b.dataset.cell);
    const g = S.g;
    if (g?.turn?.pid === S.you && g.turn.pending?.kind === "teleport") {
      confirmSheet(`Đi tới ${BOARD[i].name}?`, "Đi tới đây", () => act({ type: "teleport", sq: i }));
      return;
    }
    openCell(i);
  });
  $("#cardpop").addEventListener("click", () => { S.cardShowUntil = 0; renderCardPop(); });
  fitBoard();
  new ResizeObserver(fitBoard).observe($("#stage"));
}

// Tính kích thước bàn cờ theo khung (3D: hình thoi rộng gấp √2 cạnh).
function fitBoard() {
  const stage = $("#stage"), board = $("#board");
  if (!stage || !board) return;
  const w = stage.clientWidth;
  const is3d = stage.classList.contains("is-3d");
  const maxH = Math.max(320, window.innerHeight - (window.innerWidth >= 900 ? 90 : 120));
  let side = is3d ? Math.min(w / 1.5, maxH / 0.95) : Math.min(w - 8, maxH);
  side = Math.max(220, Math.floor(side));
  board.style.setProperty("--bs", side + "px");
  stage.style.setProperty("--bs", side + "px");
}

function setView(mode) {
  store.set("cotyphu:view", mode);
  const st = $("#stage");
  if (!st) return;
  st.classList.toggle("is-3d", mode !== "2d");
  st.classList.toggle("is-2d", mode === "2d");
  fitBoard();
  renderTop();
}

function renderGame() {
  ensureGameShell();
  renderTop();
  renderBoard();
  syncBuildings();
  syncTokens();
  renderCenter();
  renderDock();
  renderTabs();
  if (S.sheet && S.sheet.live) renderSheet();
  ensureForcedSheets();
}

function renderTop() {
  const g = S.g, p = me();
  $("#topbar").innerHTML = `
    <button class="code" id="tcode" title="Sao chép link mời"><span class="lbl">Phòng </span><b>${esc(g.code)}</b></button>
    ${!S.connected ? `<span class="conn">Đang kết nối lại…</span>` : !p ? `<span class="conn">Bạn đang xem</span>` : ""}
    <span class="grow"></span>
    ${p ? `<div class="mymoney ${p.money < 0 ? "neg" : ""}" title="Số dư của bạn">${knightSVG(pcolor(p), "knight mini")}<span class="num">${fmt(p.money)}</span></div>` : ""}
    <button class="pill-btn" id="viewbtn" title="Đổi kiểu xem bàn cờ">${view3d() ? "Xem phẳng" : "Xem 3D"}</button>
    <button class="menu-btn" id="menu" aria-label="Mở menu">⋯</button>`;
  $("#tcode").onclick = copyInvite;
  $("#menu").onclick = () => openSheet({ kind: "menu" });
  $("#viewbtn").onclick = () => setView(view3d() ? "2d" : "3d");
}

function ownerBadge(p) {
  return `<span class="own" title="Chủ: ${esc(p.name)}">${knightSVG(pcolor(p), "knight own-k")}</span>`;
}

function renderBoard() {
  const g = S.g;
  const curPos = g.turn ? pl(g.turn.pid)?.pos : null;
  const curJail = g.turn ? pl(g.turn.pid)?.inJail : false;
  const picking = g.turn?.pid === S.you && g.turn?.pending?.kind === "teleport";
  for (let i = 0; i < 40; i++) {
    const sq = BOARD[i], st = g.props[i];
    const el = $("#c" + i);
    let stripe = "", body = "", owner = "";
    if (sq.price) {
      const gc = GROUPS[sq.group].color;
      if (sq.type === "prop") {
        stripe = `<div class="stripe" style="background:${gc}"></div>`;
        body = `<span class="nm">${esc(sq.short)}</span><span class="pr">${fmt(sq.price)}</span>`;
      } else {
        const ic = sq.type === "station" ? "✈️" : sq.index === 12 ? "💡" : "🚰";
        body = `<span class="ico">${ic}</span><span class="nm">${esc(sq.short)}</span><span class="pr">${fmt(sq.price)}</span>`;
      }
      if (st?.owner) owner = ownerBadge(pl(st.owner));
    } else if (sq.type === "go") {
      body = `<span class="go-arrow">⟵</span><span class="nm big">BẮT ĐẦU</span><span class="pr">nhận 2M</span>`;
    } else if (sq.type === "jail") {
      body = `<span class="nm visit">Thăm tù</span><div class="jail-box"><span>Trong tù</span></div>`;
    } else if (sq.type === "tax") {
      body = `<span class="ico">${ICON.tax}</span><span class="nm">${esc(sq.short)}</span><span class="pr">${fmt(sq.amount)}</span>`;
    } else {
      body = `<span class="ico">${ICON[sq.type] || ""}</span><span class="nm${sq.type === "parking" || sq.type === "gotojail" ? " big" : ""}">${esc(sq.short)}</span>`;
    }
    el.innerHTML = `${stripe}<div class="body">${body}</div>${owner}`;
    el.classList.toggle("mortgaged", !!st?.mortgaged);
    el.classList.toggle("owned", !!st?.owner);
    el.classList.toggle("here", curPos === i && !curJail);
    el.classList.toggle("pick", picking);
  }
}

// ----- Nhà & khách sạn (đứng thẳng trên dải màu) -----
function syncBuildings() {
  const g = S.g, host = $("#blds");
  if (!host) return;
  let html = "";
  for (const i of BUYABLE) {
    const st = g.props[i];
    if (!st?.houses) continue;
    const c = cellBox(i);
    const inward = { bottom: [0, -1], top: [0, 1], left: [1, 0], right: [-1, 0] }[c.side];
    const depth = c.side === "left" || c.side === "right" ? c.w : c.h;
    const sx = c.x + inward[0] * (depth / 2 - depth * 0.1);
    const sy = c.y + inward[1] * (depth / 2 - depth * 0.1);
    const along = c.side === "left" || c.side === "right" ? [0, 1] : [1, 0];
    const len = c.side === "left" || c.side === "right" ? c.h : c.w;
    if (st.houses === 5) {
      html += `<div class="piece-at" style="left:${sx}%;top:${sy}%"><div class="bb"><div class="b-wrap hotel-wrap">${hotelSVG()}</div></div></div>`;
    } else {
      for (let k = 0; k < st.houses; k++) {
        const off = (k - (st.houses - 1) / 2) * len * 0.23;
        html += `<div class="piece-at" style="left:${sx + along[0] * off}%;top:${sy + along[1] * off}%"><div class="bb"><div class="b-wrap">${houseSVG()}</div></div></div>`;
      }
    }
  }
  if (host.dataset.html !== html) { host.innerHTML = html; host.dataset.html = html; }
}

// ----- Quân mã: giữ nguyên phần tử, di chuyển từng bước -----
const TOK = {};
function tokenSpot(key, k, n) {
  let x, y;
  if (key === "J") { const c = cellBox(10); x = c.x + c.w * 0.16; y = c.y - c.h * 0.16; }
  else if (key === 10) { const c = cellBox(10); x = c.x - c.w * 0.28; y = c.y + c.h * 0.28; }
  else {
    const c = cellBox(key);
    const out = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] }[c.side];
    const depth = c.side === "left" || c.side === "right" ? c.w : c.h;
    const push = c.corner ? 0 : depth * 0.12;
    x = c.x + out[0] * push; y = c.y + out[1] * push;
  }
  if (n > 1) {
    const slots = [[-1, -0.6], [1, -0.6], [0, 0.7], [-1.6, 0.7], [1.6, 0.7], [0, -1.8]];
    const [dx, dy] = slots[k % 6];
    x += dx * 1.5; y += dy * 1.5;
  }
  return { x, y };
}
function placeTok(el, spot) {
  el.style.left = spot.x + "%";
  el.style.top = spot.y + "%";
}
function makeToken(p) {
  const el = document.createElement("div");
  el.className = "piece-at tok";
  el.innerHTML = `<div class="bb"><div class="hop">${knightSVG(pcolor(p))}<span class="tag-name"></span></div></div>`;
  return el;
}
function syncTokens() {
  const g = S.g, layer = $("#toks");
  if (!layer || !g) return;
  const alive = g.players.filter((p) => !p.bankrupt);
  for (const id of Object.keys(TOK)) {
    if (!alive.some((p) => p.id === id)) { TOK[id].el.remove(); delete TOK[id]; }
  }
  const keyOf = (p) => (p.inJail ? "J" : p.pos);
  const groups = {};
  for (const p of alive) (groups[keyOf(p)] ||= []).push(p.id);
  for (const p of alive) {
    const key = keyOf(p);
    const spot = tokenSpot(key, groups[key].indexOf(p.id), groups[key].length);
    let t = TOK[p.id];
    if (!t) {
      t = TOK[p.id] = { el: makeToken(p), at: key, busy: false, color: p.color };
      layer.appendChild(t.el);
      placeTok(t.el, spot);
    }
    if (t.color !== p.color) { t.el.querySelector(".hop").innerHTML = knightSVG(pcolor(p)) + `<span class="tag-name"></span>`; t.color = p.color; }
    t.el.classList.toggle("me", p.id === S.you);
    t.el.classList.toggle("turn", g.turn?.pid === p.id);
    t.el.querySelector(".tag-name").textContent = p.name;
    t.el.style.zIndex = String(Math.round(spot.y * 10 + spot.x));
    if (t.busy) continue;
    if (t.at === key) { t.el.style.transition = "left .25s ease, top .25s ease"; placeTok(t.el, spot); continue; }
    if (reduceMotion) { t.at = key; t.el.style.transition = "none"; placeTok(t.el, spot); continue; }
    walkToken(t, key);
  }
}
function pathBetween(from, to) {
  const fwd = (to - from + 40) % 40, back = (from - to + 40) % 40;
  if (back > 0 && back <= 3 && fwd > 3) return Array.from({ length: back }, (_, k) => (from - k - 1 + 40) % 40);
  return Array.from({ length: fwd }, (_, k) => (from + k + 1) % 40);
}
function hopTo(t, spot, ms, height) {
  return new Promise((res) => {
    t.el.style.transition = `left ${ms}ms linear, top ${ms}ms linear`;
    placeTok(t.el, spot);
    const hop = t.el.querySelector(".hop");
    hop.animate(
      [{ transform: "translateY(0)" }, { transform: `translateY(-${height}%)`, offset: 0.45 }, { transform: "translateY(0)" }],
      { duration: ms, easing: "ease-out" }
    );
    setTimeout(res, ms);
  });
}
async function walkToken(t, key) {
  t.busy = true;
  const from = t.at === "J" ? 10 : t.at;
  try {
    if (key === "J") {
      await hopTo(t, tokenSpot("J", 0, 1), 650, 90);
    } else {
      const path = pathBetween(from, key);
      const ms = Math.max(110, Math.min(240, 3200 / Math.max(1, path.length)));
      for (const i of path) {
        if (!$("#toks")?.contains(t.el)) break;
        await hopTo(t, tokenSpot(i, 0, 1), ms, 38);
      }
    }
  } finally {
    t.at = key;
    t.busy = false;
    syncTokens();
  }
}

// ----- Xúc xắc 3D -----
const FACE_SHOW = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
function pipFace(n) {
  const pips = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }[n];
  return pips.map((k) => `<i style="left:${25 + ((k - 1) % 3) * 25}%;top:${25 + Math.floor((k - 1) / 3) * 25}%"></i>`).join("");
}
function cubeHTML(speed) {
  const faces = speed
    ? { 1: "<b>1</b>", 2: "<b>2</b>", 3: "<b>3</b>", 4: "<b class='sym'>🎩</b>", 5: "<b class='sym'>🚌</b>", 6: "<b class='sym'>🎩</b>" }
    : { 1: pipFace(1), 2: pipFace(2), 3: pipFace(3), 4: pipFace(4), 5: pipFace(5), 6: pipFace(6) };
  const pos = { 1: "f1", 2: "f2", 3: "f3", 4: "f4", 5: "f5", 6: "f6" };
  return `<div class="die3d ${speed ? "speed" : ""}"><div class="cube">${Object.keys(faces).map((k) => `<div class="face ${pos[k]}">${faces[k]}</div>`).join("")}</div></div>`;
}
const speedFace = (s) => (s === "bus" ? 5 : s === "mr" ? 4 : s);
function showDice(roll, animate) {
  const tray = $("#dicetray");
  if (!tray) return;
  const vals = [roll.dice[0], roll.dice[1]];
  const hasSpeed = roll.speed !== null && roll.speed !== undefined;
  if (tray.dataset.n !== String(hasSpeed ? 3 : 2)) {
    tray.innerHTML = cubeHTML(false) + cubeHTML(false) + (hasSpeed ? cubeHTML(true) : "");
    tray.dataset.n = hasSpeed ? 3 : 2;
  }
  const cubes = tray.querySelectorAll(".cube");
  const targets = [...vals, ...(hasSpeed ? [speedFace(roll.speed)] : [])];
  cubes.forEach((cube, k) => {
    const [rx, ry] = FACE_SHOW[targets[k]];
    const end = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    cube.getAnimations().forEach((a) => a.cancel());
    if (animate && !reduceMotion) {
      const sx = 360 * (2 + Math.floor(Math.random() * 2)) + rx;
      const sy = 360 * (2 + Math.floor(Math.random() * 2)) + ry;
      cube.animate(
        [
          { transform: `translate3d(0,-120%,0) rotateX(${sx + 90}deg) rotateY(${sy - 120}deg) rotateZ(${Math.random() * 180}deg)` },
          { transform: `translate3d(0,8%,0) rotateX(${rx + 30}deg) rotateY(${ry - 25}deg) rotateZ(0deg)`, offset: 0.7 },
          { transform: `translate3d(0,-10%,0) rotateX(${rx - 8}deg) rotateY(${ry + 6}deg)`, offset: 0.85 },
          { transform: end },
        ],
        { duration: 1100 + k * 140, easing: "cubic-bezier(.25,.8,.35,1)" }
      );
    }
    cube.style.transform = end;
  });
  tray.setAttribute("aria-label", `Xúc xắc: ${vals.join(" và ")}${hasSpeed ? `, xúc xắc tốc độ: ${roll.speed === "bus" ? "xe buýt" : roll.speed === "mr" ? "Ngài Monopoly" : roll.speed}` : ""}`);
}

// ----- Bảng thông tin nổi trên bàn cờ -----
function renderCenter() {
  const g = S.g, hud = $("#hud");
  if (!g || !hud) return;
  const cur = g.turn ? pl(g.turn.pid) : null;
  let head = "";
  if (g.phase === "ended") {
    const w = g.result.ranking[0];
    head = `<div class="hud-chip win">🏆 <b>${esc(w.name)}</b> thắng ván</div>`;
  } else if (g.auction) {
    const a = g.auction;
    head = `<div class="hud-chip auction">Đấu giá <b>${esc(BOARD[a.sq].short)}</b> <span class="num">${a.high ? fmt(a.high) : "–"}</span> <span class="countdown" data-ends="${a.endsAt}">--</span></div>`;
  } else if (cur) {
    head = `<div class="hud-chip">${knightSVG(pcolor(cur), "knight mini")} Lượt của <b>${esc(cur.name)}</b>${cur.id === S.you ? " (bạn)" : ""}</div>`;
  }
  const last = g.log[g.log.length - 1];
  if (!$("#dicetray")) {
    hud.innerHTML = `<div class="hud-head" id="hudhead"></div><div class="dicetray" id="dicetray" role="img"></div><div class="ticker" id="ticker"></div>`;
  }
  $("#hudhead").innerHTML = head;
  $("#ticker").textContent = last ? last.text : "";
  const r = g.lastRoll;
  if (r && S.diceShown !== r.seq) {
    showDice(r, S.diceShown !== null || S.animateDice);
    S.diceShown = r.seq;
  } else if (!r) {
    $("#dicetray").innerHTML = "";
    $("#dicetray").dataset.n = "";
  }
  S.animateDice = false;
  renderCardPop();
  updateCountdowns();
}

function renderCardPop() {
  const g = S.g, root = $("#cardpop");
  if (!g || !root) return;
  const show = g.lastCard && Date.now() < S.cardShowUntil;
  const key = show ? g.lastCard.seq : "";
  if (root.dataset.key === String(key)) return;
  root.dataset.key = key;
  root.innerHTML = show ? `<div class="card-pop" role="dialog" aria-label="Thẻ bài"><div class="card ${g.lastCard.deck}">
      <div class="deck">${g.lastCard.deck === "chance" ? "❓ Cơ Hội" : "🎁 Khí Vận"}</div>
      <p>${esc(g.lastCard.text)}</p>
      <small>${esc(pl(g.lastCard.pid)?.name || "")} rút thẻ. Chạm để đóng.</small>
    </div></div>` : "";
}

function updateCountdowns() {
  document.querySelectorAll("[data-ends]").forEach((el) => {
    const left = Math.max(0, Math.ceil((Number(el.dataset.ends) - now()) / 1000));
    el.textContent = left + "s";
    el.classList.toggle("low", left <= 3);
  });
}
setInterval(updateCountdowns, 250);

// ----- Ô thao tác -----
function bidOptions(a, p) {
  const min = a.high ? a.high + AUCTION_STEP : AUCTION_START;
  const opts = a.high ? [min, ceil10(a.high + 100), ceil10(a.high + 500)] : [min, 500, 1000];
  return [...new Set(opts)].filter((v) => v >= min);
}
function renderDock() {
  const g = S.g, p = me(), t = g.turn;
  const items = [];
  if (g.phase === "ended") {
    items.push(`<div class="dock-item"><h3>Ván đấu đã kết thúc</h3><div class="btn-row"><button class="btn btn-primary" data-a="result">Xem kết quả</button></div></div>`);
  } else if (!p) {
    items.push(`<div class="dock-item"><p>Bạn đang xem ván này. Ván sau chủ phòng mở lại phòng chờ thì bạn vào chơi được.</p></div>`);
  } else if (p.bankrupt) {
    items.push(`<div class="dock-item"><p>Bạn đã phá sản. Bạn vẫn xem được ván tới khi kết thúc.</p></div>`);
  } else {
    // Quyết định với đất thế chấp vừa nhận
    for (const d of g.decisions.filter((x) => x.pid === S.you)) {
      items.push(`<div class="dock-item">
        <h3>Bạn vừa nhận ${esc(BOARD[d.sq].name)} đang thế chấp</h3>
        <p class="muted">Chọn ngay: giải chấp luôn, hoặc giữ thế chấp và trả phí chuyển nhượng 10%.</p>
        <div class="btn-row">
          <button class="btn btn-primary" data-a="decide" data-sq="${d.sq}" data-choice="unmortgage">Giải chấp ${fmt(unmortgageCost(d.sq))}</button>
          <button class="btn" data-a="decide" data-sq="${d.sq}" data-choice="keep">Giữ, trả phí ${fmt(transferFee(d.sq))}</button>
        </div></div>`);
    }
    // Đấu giá
    if (g.auction) {
      const a = g.auction;
      const out = a.out.includes(S.you);
      const min = a.high ? a.high + AUCTION_STEP : AUCTION_START;
      const leading = a.bidder === S.you;
      items.push(`<div class="dock-item"><div class="auction-box">
        <div class="auction-line"><h3>Đấu giá ${esc(BOARD[a.sq].name)}</h3><span class="countdown" data-ends="${a.endsAt}">--</span></div>
        <div class="auction-line"><span class="auction-high">${a.high ? fmt(a.high) : "–"}</span><span class="muted">${a.bidder ? (leading ? "Bạn đang dẫn" : esc(pl(a.bidder)?.name) + " đang dẫn") : "Chưa ai trả giá"}</span></div>
        <div class="muted" style="font-size:13px">Giá đất ${fmt(BOARD[a.sq].price)}. Mỗi lần có người trả giá, đồng hồ đặt lại 10 giây.</div>
        ${out ? `<p class="muted">Bạn đã rời phiên đấu giá này.</p>` : leading ? `<p>Bạn đang trả giá cao nhất. Chờ người khác…</p>` : `
        <div class="btn-row">
          ${bidOptions(a, p).map((v, k) => `<button class="btn ${k === 0 ? "btn-primary" : ""}" data-a="bid" data-amt="${v}" ${v > p.money ? "disabled" : ""}>Trả ${fmt(v)}</button>`).join("")}
          <button class="btn" data-a="bidcustom">Nhập giá</button>
        </div>
        <button class="btn btn-ghost" data-a="withdraw">Rời đấu giá</button>`}
      </div></div>`);
    }
    // Đang nợ
    if (p.money < 0) {
      const cred = p.debtTo && p.debtTo !== "bank" ? pl(p.debtTo)?.name : "Ngân hàng";
      items.push(`<div class="dock-item">
        <p class="warn">Bạn đang nợ ${fmt(-p.money)} (${esc(cred)}).</p>
        <p class="muted">Bán nhà hoặc thế chấp đất ở tab Tài sản để trả nợ. Không đủ thì tuyên bố phá sản.</p>
        <div class="btn-row"><button class="btn" data-a="tab" data-tab="assets">Mở Tài sản</button><button class="btn btn-danger" data-a="bankrupt">Tuyên bố phá sản</button></div>
      </div>`);
    }
    // Đề nghị giao dịch tới mình
    const incoming = g.trades.filter((x) => x.to === S.you);
    if (incoming.length) {
      items.push(`<div class="dock-item"><p><b>${incoming.length} đề nghị giao dịch</b> đang chờ bạn trả lời.</p><div class="btn-row"><button class="btn" data-a="tab" data-tab="trades">Xem đề nghị</button></div></div>`);
    }
    // Lượt của mình
    if (t && t.pid === S.you && !g.auction) {
      const pend = t.pending;
      if (pend?.kind === "buy") {
        const sq = BOARD[pend.sq];
        items.push(`<div class="dock-item">
          <h3>${esc(sq.name)} chưa có chủ</h3>
          <p class="muted">Giá ${fmt(sq.price)}. Không mua thì ô này được đem ra đấu giá ngay cho mọi người.</p>
          <div class="btn-row">
            <button class="btn btn-primary" data-a="buy" ${p.money < sq.price ? "disabled" : ""}>Mua ${fmt(sq.price)}</button>
            <button class="btn" data-a="decline">Không mua</button>
          </div>
          <button class="btn btn-ghost" data-a="cell" data-sq="${pend.sq}">Xem tiền thuê của ô này</button>
        </div>`);
      } else if (pend?.kind === "bus") {
        items.push(`<div class="dock-item">
          <h3>🚌 Xe buýt: chọn số bước</h3>
          <div class="btn-row">
            <button class="btn" data-a="bus" data-choice="a">Đi ${pend.a} bước</button>
            <button class="btn" data-a="bus" data-choice="b">Đi ${pend.b} bước</button>
            <button class="btn btn-primary" data-a="bus" data-choice="sum">Đi ${pend.a + pend.b} bước</button>
          </div></div>`);
      } else if (pend?.kind === "teleport") {
        items.push(`<div class="dock-item"><h3>Ba viên giống nhau!</h3><p>Chạm vào ô bất kỳ trên bàn cờ để đi tới đó.</p></div>`);
      } else if (t.stage === "start" && p.inJail) {
        items.push(`<div class="dock-item">
          <h3>Bạn đang ở tù</h3>
          <p class="muted">Lần thử tung đôi thứ ${p.jailTurns + 1}/3.${p.jailTurns === 2 ? " Nếu không ra đôi, bạn bắt buộc nộp 500k và đi tiếp." : ""}</p>
          <div class="btn-row">
            <button class="btn btn-primary" data-a="roll" ${p.money < 0 ? "disabled" : ""}>Tung tìm đôi</button>
            <button class="btn" data-a="payJail" ${p.money < JAIL_FINE ? "disabled" : ""}>Nộp phạt ${fmt(JAIL_FINE)}</button>
            ${p.jailCards.length ? `<button class="btn" data-a="useJailCard">Dùng thẻ ra tù</button>` : ""}
          </div></div>`);
      } else if (t.stage === "start") {
        items.push(`<div class="dock-item"><h3>Tới lượt bạn</h3>${t.speed ? `<p class="muted">Bạn tung cả xúc xắc tốc độ.</p>` : ""}<div class="btn-row"><button class="btn btn-primary" data-a="roll" ${p.money < 0 ? "disabled" : ""}>Tung xúc xắc</button></div></div>`);
      } else if (t.stage === "done" && t.canRollAgain) {
        items.push(`<div class="dock-item"><h3>Bạn tung được đôi!</h3><div class="btn-row"><button class="btn btn-primary" data-a="roll" ${p.money < 0 ? "disabled" : ""}>Tung tiếp</button></div></div>`);
      } else if (t.stage === "done") {
        items.push(`<div class="dock-item"><p class="muted">Bạn có thể xây nhà, thế chấp hoặc giao dịch trước khi kết thúc lượt.</p><div class="btn-row"><button class="btn btn-primary" data-a="endTurn" ${p.money < 0 ? "disabled" : ""}>Kết thúc lượt</button></div></div>`);
      }
    } else if (t && !g.auction) {
      const c = pl(t.pid);
      let what = "";
      if (t.pending?.kind === "buy") what = ` đang cân nhắc mua ${esc(BOARD[t.pending.sq].name)}`;
      else if (t.pending?.kind === "bus") what = " đang chọn số bước đi xe buýt";
      else if (t.pending?.kind === "teleport") what = " đang chọn ô để đi tới";
      items.push(`<div class="dock-item"><p><span class="kchip inline">${knightSVG(pcolor(c), "knight mini")}</span> Đang chờ <b>${esc(c?.name)}</b>${what}…</p><p class="muted" style="font-size:13px">Trong lúc chờ, bạn vẫn xây nhà, thế chấp và giao dịch được.</p></div>`);
    }
  }
  $("#dock").innerHTML = items.join("");
  updateCountdowns();
}

// ----- Tab -----
function renderTabs() {
  const g = S.g;
  const nIn = g.trades.filter((x) => x.to === S.you).length;
  const tabs = [["players", "Người chơi"], ["assets", "Tài sản"], ["trades", "Giao dịch"], ["log", "Nhật ký"]];
  $("#tabs").innerHTML = tabs.map(([k, t]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${t}${k === "trades" && nIn ? `<span class="badge">${nIn}</span>` : ""}</button>`).join("");
  const body = { players: tabPlayers, assets: tabAssets, trades: tabTrades, log: tabLog }[S.tab]();
  $("#tabbody").innerHTML = body;
}

function netWorth(p) {
  let v = p.money;
  for (const i of BUYABLE) {
    const st = S.g.props[i];
    if (st?.owner !== p.id) continue;
    v += st.mortgaged ? BOARD[i].price - mortgageValue(i) : BOARD[i].price;
    v += (st.houses || 0) * GROUPS[BOARD[i].group].house;
  }
  return v;
}

function tabPlayers() {
  const g = S.g, online = new Set(g.online);
  const order = g.order.length ? g.order.map(pl).filter(Boolean) : g.players;
  return order.map((p) => {
    const owned = BUYABLE.filter((i) => g.props[i]?.owner === p.id);
    const status = [];
    if (p.bankrupt) status.push(`<span class="tag tag-red">Phá sản</span>`);
    if (p.inJail) status.push(`<span class="tag">Trong tù</span>`);
    if (p.money < 0 && !p.bankrupt) status.push(`<span class="tag tag-red">Đang nợ</span>`);
    if (p.jailCards.length) status.push(`<span class="tag">${p.jailCards.length} thẻ ra tù</span>`);
    if (p.id === g.hostId) status.push(`<span class="tag tag-gold">Chủ phòng</span>`);
    return `<div class="prow ${g.turn?.pid === p.id ? "turn" : ""} ${p.bankrupt ? "dead" : ""}">
      <span class="kchip">${knightSVG(pcolor(p), "knight mini")}</span>
      <span class="pname">${esc(p.name)}${p.id === S.you ? " (bạn)" : ""} <span class="dot ${online.has(p.id) ? "on" : ""}" style="display:inline-block;vertical-align:1px"></span></span>
      <span class="money ${p.money < 0 ? "neg" : ""}">${fmt(p.money)}</span>
      <div class="meta">
        <span>Tổng tài sản ${fmt(netWorth(p))}</span>
        <span class="mini">${Object.keys(GROUPS).filter((gk) => owned.some((i) => BOARD[i].group === gk)).map((gk) => `<span class="mini-g" title="${GROUPS[gk].name}">${owned.filter((i) => BOARD[i].group === gk).map((i) => `<i class="${g.props[i].mortgaged ? "mg" : ""}" style="background:${GROUPS[gk].color}" title="${esc(BOARD[i].name)}"></i>`).join("")}</span>`).join("")}</span>
        ${status.join("")}
        ${p.id !== S.you && !p.bankrupt && me() && !me().bankrupt && g.phase === "playing" ? `<button class="btn btn-sm" data-a="trade" data-to="${esc(p.id)}" style="margin-left:auto">Giao dịch</button>` : ""}
      </div>
    </div>`;
  }).join("");
}

function canBuild(i) {
  const g = S.g, sq = BOARD[i], st = g.props[i];
  if (sq.type !== "prop") return null;
  const members = GROUP_MEMBERS[sq.group];
  if (!members.every((j) => g.props[j].owner === S.you)) return "Cần đủ bộ màu";
  if (members.some((j) => g.props[j].mortgaged)) return "Có ô đang thế chấp";
  if (st.houses >= 5) return "Đã có khách sạn";
  if (st.houses !== Math.min(...members.map((j) => g.props[j].houses))) return "Phải xây đều";
  if (st.houses === 4 && g.hotels <= 0) return "Hết khách sạn";
  if (st.houses < 4 && g.houses <= 0) return "Hết nhà";
  return "";
}

function tabAssets() {
  const g = S.g, p = me();
  if (!p) return `<p class="empty">Bạn đang xem ván này.</p>`;
  const mine = BUYABLE.filter((i) => g.props[i]?.owner === S.you);
  const groups = {};
  for (const i of mine) (groups[BOARD[i].group] ||= []).push(i);
  let html = `<p class="muted" style="font-size:13px;margin:8px 0">Ngân hàng còn ${g.houses} nhà, ${g.hotels} khách sạn.${p.jailCards.length ? ` Bạn có ${p.jailCards.length} thẻ Ra tù miễn phí.` : ""}</p>`;
  if (!mine.length) html += `<p class="empty">Bạn chưa có ô đất nào. Dừng ở ô chưa có chủ để mua, hoặc thắng đấu giá.</p>`;
  for (const gk of Object.keys(GROUPS)) {
    if (!groups[gk]) continue;
    const full = GROUP_MEMBERS[gk].every((j) => g.props[j].owner === S.you);
    const anyHouse = GROUP_MEMBERS[gk].some((j) => g.props[j].houses > 0);
    html += `<div class="group"><div class="group-head"><span class="sw" style="background:${GROUPS[gk].color}"></span>${GROUPS[gk].name} ${full ? `<span class="tag tag-gold">Đủ bộ</span>` : `<span class="muted" style="font-weight:400">${groups[gk].length}/${GROUP_MEMBERS[gk].length}</span>`}</div>`;
    for (const i of groups[gk]) {
      const sq = BOARD[i], st = g.props[i];
      const hp = GROUPS[gk].house;
      const bReason = canBuild(i);
      const maxH = Math.max(...GROUP_MEMBERS[gk].map((j) => g.props[j].houses));
      const houses = st.houses === 5 ? "1 khách sạn" : st.houses ? `${st.houses} nhà` : "";
      const btns = [];
      if (sq.type === "prop" && !st.mortgaged && full) {
        btns.push(`<button class="btn btn-sm" data-a="build" data-sq="${i}" ${bReason || p.money < hp ? `disabled title="${esc(bReason || "Không đủ tiền")}"` : ""}>${st.houses === 4 ? "Lên khách sạn" : "Xây nhà"} ${fmt(hp)}</button>`);
        if (st.houses) btns.push(`<button class="btn btn-sm" data-a="sell" data-sq="${i}" ${st.houses !== maxH ? `disabled title="Phải bán đều"` : ""}>Bán ${st.houses === 5 ? "khách sạn" : "nhà"} +${fmt(hp / 2)}</button>`);
      }
      if (st.mortgaged) btns.push(`<button class="btn btn-sm" data-a="unmortgage" data-sq="${i}" ${p.money < unmortgageCost(i) ? "disabled" : ""}>Giải chấp ${fmt(unmortgageCost(i))}</button>`);
      else btns.push(`<button class="btn btn-sm" data-a="mortgage" data-sq="${i}" ${sq.type === "prop" && anyHouse ? `disabled title="Bán hết nhà trong bộ màu trước"` : ""}>Thế chấp +${fmt(mortgageValue(i))}</button>`);
      html += `<div class="asset">
        <button class="btn-ghost asset-name" style="border:0;background:none;text-align:left;padding:0" data-a="cell" data-sq="${i}">${esc(sq.name)} <small>${[houses, st.mortgaged ? "đang thế chấp" : ""].filter(Boolean).join(", ")}</small></button>
        <span class="num muted">${fmt(sq.price)}</span>
        <div class="btn-row">${btns.join("")}</div>
      </div>`;
    }
    html += `</div>`;
  }
  if (!p.bankrupt && g.phase === "playing") html += `<div style="margin-top:18px"><button class="btn btn-danger btn-sm" data-a="resign">Rời ván (bỏ cuộc)</button></div>`;
  return html;
}

function sideText(side) {
  const items = [];
  if (side.money) items.push(`<li class="num">${fmt(side.money)}</li>`);
  for (const i of side.props) items.push(`<li>${esc(BOARD[i].name)}${S.g.props[i]?.mortgaged ? " <small>(thế chấp)</small>" : ""}</li>`);
  for (const c of side.cards) items.push(`<li>Thẻ Ra tù</li>`);
  return items.length ? `<ul>${items.join("")}</ul>` : `<span class="muted">Không có gì</span>`;
}

function tabTrades() {
  const g = S.g;
  if (!me()) return `<p class="empty">Bạn đang xem ván này.</p>`;
  const inc = g.trades.filter((x) => x.to === S.you);
  const out = g.trades.filter((x) => x.from === S.you);
  const others = g.trades.filter((x) => x.to !== S.you && x.from !== S.you);
  let h = "";
  if (!me().bankrupt && g.phase === "playing") h += `<div style="margin:10px 0"><button class="btn btn-primary" data-a="trade">Tạo đề nghị giao dịch</button></div>`;
  h += `<h3 style="font-size:15px;margin:14px 0 4px">Gửi tới bạn</h3>`;
  h += inc.length ? inc.map((t) => `<div class="trade">
      <div><b>${esc(pl(t.from)?.name)}</b> đề nghị:</div>
      <div class="trade-cols"><div><b>Bạn nhận</b>${sideText(t.give)}</div><div><b>Bạn đưa</b>${sideText(t.want)}</div></div>
      <div class="btn-row"><button class="btn btn-primary btn-sm" data-a="accept" data-id="${t.id}">Đồng ý</button><button class="btn btn-sm" data-a="counter" data-id="${t.id}">Trả giá lại</button><button class="btn btn-sm" data-a="reject" data-id="${t.id}">Từ chối</button></div>
    </div>`).join("") : `<p class="empty">Chưa có đề nghị nào.</p>`;
  h += `<h3 style="font-size:15px;margin:14px 0 4px">Bạn đã gửi</h3>`;
  h += out.length ? out.map((t) => `<div class="trade">
      <div>Tới <b>${esc(pl(t.to)?.name)}</b>, đang chờ trả lời</div>
      <div class="trade-cols"><div><b>Bạn đưa</b>${sideText(t.give)}</div><div><b>Bạn nhận</b>${sideText(t.want)}</div></div>
      <div class="btn-row"><button class="btn btn-sm" data-a="cancel" data-id="${t.id}">Hủy đề nghị</button></div>
    </div>`).join("") : `<p class="empty">Chưa gửi đề nghị nào.</p>`;
  if (others.length) h += `<p class="muted" style="font-size:13px">${others.length} đề nghị khác đang chờ giữa những người chơi khác.</p>`;
  return h;
}

function tabLog() {
  const items = [...S.g.log].reverse().slice(0, 120);
  return `<ul class="loglist">${items.map((l) => `<li>${esc(l.text)}</li>`).join("")}</ul>`;
}

// ---------- Bảng trượt ----------
function openSheet(sheet) {
  if (sheet.kind === "cell" || sheet.kind === "menu" || sheet.kind === "over") sheet.live = true;
  S.sheet = sheet;
  renderSheet();
}
function closeSheet() {
  S.sheet = null;
  $("#sheet-root").innerHTML = "";
}
function confirmSheet(text, okLabel, onOk, danger) {
  openSheet({ kind: "confirm", text, okLabel, onOk, danger });
}
function ensureForcedSheets() {
  if (S.sheet?.kind === "over" && S.g.phase !== "ended") closeSheet();
}

function renderSheet() {
  const sh = S.sheet;
  if (!sh) return;
  const keep = captureFocus();
  let inner = "";
  if (sh.kind === "cell") inner = sheetCell(sh.i);
  else if (sh.kind === "menu") inner = sheetMenu();
  else if (sh.kind === "confirm") inner = `<div class="sheet-head"><h2>${esc(sh.text)}</h2><button class="x" data-close aria-label="Đóng">✕</button></div>
      ${sh.detail ? `<p class="muted">${esc(sh.detail)}</p>` : ""}
      <div class="btn-row" style="margin-top:12px"><button class="btn ${sh.danger ? "btn-danger" : "btn-primary"}" id="ok">${esc(sh.okLabel)}</button><button class="btn" data-close>Thôi</button></div>`;
  else if (sh.kind === "trade") inner = sheetTrade(sh);
  else if (sh.kind === "bid") inner = sheetBid();
  else if (sh.kind === "over") inner = sheetOver();
  $("#sheet-root").innerHTML = `<div class="sheet-bg" id="sheet-bg"><div class="sheet" role="dialog" aria-modal="true">${inner}</div></div>`;
  $("#sheet-bg").onclick = (e) => { if (e.target.id === "sheet-bg" || e.target.closest("[data-close]")) closeSheet(); };
  if (sh.kind === "confirm") $("#ok").onclick = () => { const f = sh.onOk; closeSheet(); f(); };
  if (sh.kind === "trade") bindTrade(sh);
  if (sh.kind === "bid") bindBid();
  restoreFocus(keep);
}

function rentRows(i) {
  const sq = BOARD[i], st = S.g.props[i];
  if (sq.type === "prop") {
    const full = st?.owner && GROUP_MEMBERS[sq.group].every((j) => S.g.props[j].owner === st.owner);
    const h = st?.houses || 0;
    const rows = [
      ["Đất trống", sq.rent[0], h === 0 && !full],
      ["Đủ bộ màu, chưa xây", sq.rent[0] * 2, h === 0 && full],
      ["1 nhà", sq.rent[1], h === 1], ["2 nhà", sq.rent[2], h === 2], ["3 nhà", sq.rent[3], h === 3], ["4 nhà", sq.rent[4], h === 4],
      ["Khách sạn", sq.rent[5], h === 5],
    ];
    return rows.map(([l, v, cur]) => `<tr class="${cur && st?.owner ? "cur" : ""}"><td>${l}</td><td>${fmt(v)}</td></tr>`).join("")
      + `<tr><td>Giá mỗi nhà / khách sạn</td><td>${fmt(GROUPS[sq.group].house)}</td></tr>`;
  }
  if (sq.type === "station") {
    const n = st?.owner ? GROUP_MEMBERS.station.filter((j) => S.g.props[j].owner === st.owner).length : 0;
    return [1, 2, 3, 4].map((k) => `<tr class="${n === k ? "cur" : ""}"><td>Chủ có ${k} sân bay</td><td>${fmt(STATION_RENT[k])}</td></tr>`).join("");
  }
  const n = st?.owner ? GROUP_MEMBERS.util.filter((j) => S.g.props[j].owner === st.owner).length : 0;
  return `<tr class="${n === 1 ? "cur" : ""}"><td>Chủ có 1 công ty</td><td>40k × điểm</td></tr><tr class="${n === 2 ? "cur" : ""}"><td>Chủ có 2 công ty</td><td>100k × điểm</td></tr>`;
}

function rentNow(i) {
  const g = S.g, sq = BOARD[i], st = g.props[i];
  if (!st?.owner || st.mortgaged) return 0;
  if (sq.type === "prop") {
    if (st.houses) return sq.rent[st.houses];
    return GROUP_MEMBERS[sq.group].every((j) => g.props[j].owner === st.owner) ? sq.rent[0] * 2 : sq.rent[0];
  }
  if (sq.type === "station") return STATION_RENT[GROUP_MEMBERS.station.filter((j) => g.props[j].owner === st.owner).length];
  return null;
}

// Khối thao tác cho ô của chính mình: xây / bán / thế chấp, kèm số liệu trước–sau.
function manageBlock(i) {
  const g = S.g, sq = BOARD[i], st = g.props[i], p = me();
  const rows = [];
  const full = sq.type === "prop" && GROUP_MEMBERS[sq.group].every((j) => g.props[j].owner === S.you);
  if (sq.type === "prop" && !st.mortgaged) {
    const hp = GROUPS[sq.group].house;
    const reason = canBuild(i);
    const label = st.houses === 4 ? "Nâng lên khách sạn" : st.houses === 5 ? "Đã có khách sạn" : `Xây nhà thứ ${st.houses + 1}`;
    const after = st.houses < 5 ? sq.rent[st.houses + 1] : null;
    const why = !full ? "Cần sở hữu đủ cả bộ màu mới được xây." : reason ? reason + "." : p.money < hp ? `Bạn cần ${fmt(hp)}, đang có ${fmt(p.money)}.` : "";
    rows.push(`<div class="act-card">
      <div class="act-top"><span class="act-ico">${st.houses >= 4 ? hotelSVG() : houseSVG()}</span><div><b>${label}</b><small>Giá ${fmt(hp)}${after ? `. Tiền thuê sau khi xây: ${fmt(rentNow(i))} → <b>${fmt(after)}</b>` : ""}</small></div></div>
      ${why ? `<p class="act-why">${esc(why)}</p>` : ""}
      <button class="btn btn-primary" data-a="build" data-sq="${i}" ${why || st.houses >= 5 ? "disabled" : ""}>${st.houses === 4 ? "Lên khách sạn" : "Xây nhà"} – trả ${fmt(hp)}</button>
      <p class="act-note">Ngân hàng còn ${g.houses} nhà, ${g.hotels} khách sạn. Phải xây đều các ô cùng màu.</p>
    </div>`);
    if (st.houses) {
      const maxH = Math.max(...GROUP_MEMBERS[sq.group].map((j) => g.props[j].houses));
      const back = st.houses === 5 ? 4 : st.houses - 1;
      rows.push(`<div class="act-card">
        <div class="act-top"><span class="act-ico sell">↩</span><div><b>Bán ${st.houses === 5 ? "khách sạn (về 4 nhà)" : "1 nhà"}</b><small>Nhận lại ${fmt(hp / 2)} (50% giá). Tiền thuê: ${fmt(rentNow(i))} → ${fmt(back ? sq.rent[back] : sq.rent[0] * 2)}</small></div></div>
        ${st.houses !== maxH ? `<p class="act-why">Phải bán đều: bán ở ô có nhiều nhà nhất trong bộ trước.</p>` : ""}
        <button class="btn" data-a="sell" data-sq="${i}" ${st.houses !== maxH ? "disabled" : ""}>Bán – nhận ${fmt(hp / 2)}</button>
      </div>`);
    }
  }
  const anyHouse = sq.type === "prop" && GROUP_MEMBERS[sq.group].some((j) => g.props[j].houses > 0);
  if (st.mortgaged) {
    const cost = unmortgageCost(i);
    rows.push(`<div class="act-card">
      <div class="act-top"><span class="act-ico mg">🔓</span><div><b>Giải chấp</b><small>Trả ${fmt(cost)} (giá thế chấp ${fmt(mortgageValue(i))} + 10% lãi). Sau đó ô thu tiền thuê trở lại.</small></div></div>
      <button class="btn btn-primary" data-a="unmortgage" data-sq="${i}" ${p.money < cost ? "disabled" : ""}>Giải chấp – trả ${fmt(cost)}</button>
    </div>`);
  } else {
    rows.push(`<div class="act-card">
      <div class="act-top"><span class="act-ico mg">🏦</span><div><b>Thế chấp</b><small>Nhận ngay ${fmt(mortgageValue(i))}. Trong lúc thế chấp, ô này không thu tiền thuê. Chuộc lại mất ${fmt(unmortgageCost(i))}.</small></div></div>
      ${anyHouse ? `<p class="act-why">Phải bán hết nhà trong bộ màu trước khi thế chấp.</p>` : ""}
      <button class="btn" data-a="mortgage" data-sq="${i}" ${anyHouse ? "disabled" : ""}>Thế chấp – nhận ${fmt(mortgageValue(i))}</button>
    </div>`);
  }
  return `<h3 class="sheet-sub">Quản lý ô của bạn</h3><div class="act-list">${rows.join("")}</div>`;
}

function deedHTML(i, compact) {
  const sq = BOARD[i];
  const color = GROUPS[sq.group].color;
  return `<div class="deed ${compact ? "compact" : ""}">
      <div class="deed-top" style="background:${color}"><small>${sq.type === "prop" ? `Nhóm ${GROUPS[sq.group].name.toLowerCase()}` : GROUPS[sq.group].name}</small><b>${esc(sq.name)}</b></div>
      <table>${rentRows(i)}
        <tr><td>Giá mua</td><td>${fmt(sq.price)}</td></tr>
        <tr><td>Giá trị thế chấp</td><td>${fmt(mortgageValue(i))}</td></tr>
      </table>
      ${!compact && sq.type === "util" ? `<div class="note">Người dừng ở đây tung lại 2 xúc xắc để tính tiền thuê.</div>` : ""}
      ${!compact && sq.type === "prop" ? `<div class="note">Sở hữu đủ bộ màu thì tiền thuê đất trống được nhân đôi.</div>` : ""}
    </div>`;
}

function sheetCell(i) {
  const sq = BOARD[i], g = S.g, st = g.props[i], p = me();
  const here = g.players.filter((x) => !x.bankrupt && x.pos === i && !(i === 10 && x.inJail)).map((x) => esc(x.name));
  let body = "";
  if (sq.price) {
    const owner = st?.owner ? pl(st.owner) : null;
    const status = owner
      ? `<p class="owner-line">${knightSVG(pcolor(owner), "knight mini")} Chủ: <b>${esc(owner.name)}</b>${owner.id === S.you ? " (bạn)" : ""}${st.houses === 5 ? ", có khách sạn" : st.houses ? `, ${st.houses} nhà` : ""}${st.mortgaged ? ", <b>đang thế chấp</b>" : ""}${rentNow(i) ? `. Tiền thuê hiện tại: <b>${fmt(rentNow(i))}</b>` : ""}</p>`
      : `<p class="owner-line">Chưa có chủ (thuộc Ngân hàng).</p>`;
    body = deedHTML(i) + status;
    const playing = g.phase === "playing" && p && !p.bankrupt;
    if (playing && owner && owner.id === S.you) body += manageBlock(i);
    else if (playing && owner && !owner.bankrupt) {
      const locked = sq.type === "prop" && GROUP_MEMBERS[sq.group].some((j) => g.props[j].houses > 0);
      body += locked
        ? `<p class="act-why">Bộ màu này đang có nhà nên chưa giao dịch được. ${esc(owner.name)} phải bán hết nhà trước.</p>`
        : `<button class="btn btn-primary wide" data-a="tradefor" data-sq="${i}">Đề nghị mua ô này từ ${esc(owner.name)}</button>`;
    }
  } else {
    const desc = {
      go: "Mỗi lần đi qua hoặc dừng ở đây, nhận 2M từ Ngân hàng.",
      chest: "Rút lá Khí Vận trên cùng và làm theo hướng dẫn.",
      chance: "Rút lá Cơ Hội trên cùng và làm theo hướng dẫn.",
      tax: `Nộp ${fmt(sq.amount || 0)} cho Ngân hàng.`,
      jail: "Đi ngang hoặc dừng ở đây chỉ là thăm tù. Người trong tù ra bằng cách nộp 500k, dùng thẻ Ra tù, hoặc tung được đôi (tối đa 3 lần).",
      parking: "Nghỉ ngơi, không có gì xảy ra.",
      gotojail: "Vào thẳng tù, không nhận 2M dù đi qua ô BẮT ĐẦU. Lượt kết thúc ngay.",
    }[sq.type];
    body = `<p>${desc}</p>`;
  }
  return `<div class="sheet-head"><h2>${esc(sq.name)}</h2><button class="x" data-close aria-label="Đóng">✕</button></div>
    ${body}
    ${here.length ? `<p class="muted">Đang đứng ở đây: ${here.join(", ")}</p>` : ""}`;
}

// Bấm vào ô: ô của người khác (giao dịch được) mở thẳng bảng đề nghị mua; còn lại mở chi tiết.
function openCell(i) {
  const g = S.g, st = g.props[i], p = me();
  const owner = st?.owner ? pl(st.owner) : null;
  const locked = BOARD[i].type === "prop" && GROUP_MEMBERS[BOARD[i].group].some((j) => g.props[j].houses > 0);
  if (g.phase === "playing" && p && !p.bankrupt && owner && owner.id !== S.you && !owner.bankrupt && !locked) {
    openTrade(owner.id, { want: { props: [i], cardIdx: [] }, focus: i });
  } else openSheet({ kind: "cell", i });
}

function sheetMenu() {
  const g = S.g, host = g.hostId === S.you, p = me();
  return `<div class="sheet-head"><h2>Phòng ${esc(g.code)}</h2><button class="x" data-close aria-label="Đóng">✕</button></div>
    <p class="muted" style="margin-top:0">${g.settings.speedDie ? "Có Xúc xắc tốc độ. " : ""}Cách tính thắng: ${{ networth: "tổng tài sản", cash: "tiền mặt", last: "người trụ lại cuối cùng" }[g.settings.winMode]}.</p>
    <div class="menu-list">
      <button class="btn" data-m="copy">Sao chép link mời</button>
      ${navigator.share ? `<button class="btn" data-m="share">Chia sẻ link mời…</button>` : ""}
      ${g.phase === "ended" ? `<button class="btn" data-m="result">Xem kết quả</button>` : ""}
      ${host && g.phase === "playing" ? `<button class="btn" data-m="end">Kết thúc ván và tính điểm</button>` : ""}
      ${host && g.phase === "ended" ? `<button class="btn btn-primary" data-m="restart">Mở ván mới (về phòng chờ)</button>` : ""}
      ${p && !p.bankrupt && g.phase === "playing" ? `<button class="btn btn-danger" data-m="resign">Rời ván (bỏ cuộc)</button>` : ""}
      <button class="btn" data-m="home">Về trang chủ</button>
    </div>`;
}

function sheetOver() {
  const g = S.g;
  if (!g.result) return "";
  const r = g.result;
  const reason = { bankrupt: "Có người phá sản nên ván kết thúc.", last: "Chỉ còn một người trụ lại.", host: "Chủ phòng đã kết thúc ván." }[r.reason];
  return `<div class="sheet-head"><h2>🏆 ${esc(r.ranking[0].name)} thắng!</h2><button class="x" data-close aria-label="Đóng">✕</button></div>
    <p class="muted" style="margin-top:0">${reason} Xếp hạng theo ${r.mode === "cash" ? "tiền mặt" : "tổng tài sản"}.</p>
    <table class="result-table">
      <tr><th>#</th><th>Người chơi</th><th class="n">Tiền mặt</th><th class="n">Tổng tài sản</th></tr>
      ${r.ranking.map((x, k) => `<tr class="${k === 0 ? "win" : ""}"><td>${k + 1}</td><td>${esc(x.name)}${x.bankrupt ? " <small class='muted'>(phá sản)</small>" : ""}</td><td class="n">${fmt(x.cash)}</td><td class="n">${fmt(x.worth)}</td></tr>`).join("")}
    </table>
    <div class="menu-list">
      ${g.hostId === S.you ? `<button class="btn btn-primary" data-m="restart">Chơi ván mới với cả nhóm</button>` : `<p class="muted">Chờ chủ phòng mở ván mới.</p>`}
      <button class="btn" data-m="home">Về trang chủ</button>
    </div>`;
}

function sheetBid() {
  const a = S.g.auction;
  if (!a) return `<div class="sheet-head"><h2>Phiên đấu giá đã kết thúc</h2><button class="x" data-close>✕</button></div>`;
  const min = a.high ? a.high + AUCTION_STEP : AUCTION_START;
  return `<div class="sheet-head"><h2>Trả giá ${esc(BOARD[a.sq].name)}</h2><button class="x" data-close aria-label="Đóng">✕</button></div>
    <p class="muted" style="margin-top:0">Tối thiểu ${fmt(min)}, bội số của 10k. Gõ kiểu 1.5M hoặc 800k. Bạn có ${fmt(me()?.money || 0)}.</p>
    <div class="money-in"><input class="input" id="bidin" inputmode="decimal" placeholder="${fmt(min)}" autocomplete="off" /><button class="btn btn-primary" id="bidok">Trả giá</button></div>
    <div class="preview" id="bidprev"></div>`;
}
function bindBid() {
  const inp = $("#bidin");
  if (!inp) return;
  const upd = () => {
    const v = parseMoney(inp.value);
    $("#bidprev").textContent = inp.value ? (isNaN(v) ? "Không hiểu số tiền này." : `= ${fmt(v)}`) : "";
    $("#bidprev").classList.toggle("bad", isNaN(v));
  };
  inp.oninput = upd;
  const go = () => {
    const v = parseMoney(inp.value);
    if (!v || isNaN(v)) { toast("Nhập số tiền hợp lệ.", "err"); return; }
    act({ type: "bid", amount: v });
    closeSheet();
  };
  $("#bidok").onclick = go;
  inp.onkeydown = (e) => { if (e.key === "Enter") go(); };
  setTimeout(() => inp.focus(), 50);
}

// ----- Tạo đề nghị giao dịch -----
function tradeable(pid) {
  const g = S.g;
  return BUYABLE.filter((i) => g.props[i]?.owner === pid && !GROUP_MEMBERS[BOARD[i].group].some((j) => g.props[j].houses > 0));
}
function sheetTrade(sh) {
  const g = S.g, p = me();
  const others = g.players.filter((x) => x.id !== S.you && !x.bankrupt);
  if (!sh.to) sh.to = others[0]?.id;
  const partner = pl(sh.to);
  if (!partner) return `<div class="sheet-head"><h2>Không còn ai để giao dịch</h2><button class="x" data-close>✕</button></div>`;
  const list = (pid, sideKey) => {
    const owner = pl(pid);
    const props = tradeable(pid);
    let h = props.map((i) => `<label class="check"><input type="checkbox" data-side="${sideKey}" data-prop="${i}" ${sh[sideKey].props.includes(i) ? "checked" : ""}/><span class="sw" style="background:${GROUPS[BOARD[i].group].color}"></span>${esc(BOARD[i].name)}${g.props[i].mortgaged ? " <small class='muted'>(thế chấp)</small>" : ""}</label>`).join("");
    owner.jailCards.forEach((c, k) => { h += `<label class="check"><input type="checkbox" data-side="${sideKey}" data-card="${c}" data-k="${k}" ${sh[sideKey].cardIdx.includes(k) ? "checked" : ""}/>Thẻ Ra tù miễn phí</label>`; });
    return h || `<p class="muted" style="margin:4px 0">Không có đất/thẻ nào giao dịch được (đất trong bộ màu có nhà phải bán nhà trước).</p>`;
  };
  return `<div class="sheet-head"><h2>${sh.counterOf ? "Trả giá lại" : sh.focus !== undefined ? `Mua ${esc(BOARD[sh.focus].name)}` : "Đề nghị giao dịch"}</h2><button class="x" data-close aria-label="Đóng">✕</button></div>
    ${sh.focus !== undefined ? `${deedHTML(sh.focus, true)}<p class="owner-line">${knightSVG(pcolor(partner), "knight mini")} Chủ: <b>${esc(partner.name)}</b>. Nhập số tiền bạn trả bên dưới (hoặc thêm đất/thẻ để đổi), rồi gửi đề nghị. <button class="btn-link" data-a="cell" data-sq="${sh.focus}">Xem thẻ đất</button></p>` : ""}
    <div class="builder">
      ${sh.focus !== undefined ? "" : sh.counterOf ? `<p class="muted" style="margin:0">Gửi lại cho <b>${esc(partner.name)}</b>. Đề nghị cũ sẽ được thay bằng đề nghị này.</p>` : `
      <div class="field" style="margin:0"><label for="tto" style="color:var(--muted)">Giao dịch với</label>
        <select class="input" id="tto" style="border-color:var(--line)">${others.map((x) => `<option value="${esc(x.id)}" ${x.id === sh.to ? "selected" : ""}>${esc(x.name)} (${fmt(x.money)})</option>`).join("")}</select></div>`}
      <div class="side-box"><h3>Bạn đưa</h3>
        <div class="money-in"><input class="input" id="tgive" inputmode="decimal" placeholder="Tiền, vd 500k hoặc 1.5M" value="${esc(sh.giveMoney)}" autocomplete="off"/></div>
        <div class="preview" id="tgivep"></div>
        ${list(S.you, "give")}
      </div>
      <div class="side-box"><h3>Bạn nhận từ ${esc(partner.name)}</h3>
        <div class="money-in"><input class="input" id="twant" inputmode="decimal" placeholder="Tiền, vd 500k hoặc 1.5M" value="${esc(sh.wantMoney)}" autocomplete="off"/></div>
        <div class="preview" id="twantp"></div>
        ${list(sh.to, "want")}
      </div>
      <button class="btn btn-primary" id="tsend">Gửi đề nghị</button>
    </div>`;
}
function bindTrade(sh) {
  const g = S.g;
  if ($("#tto")) $("#tto").onchange = (e) => { sh.to = e.target.value; sh.want = { props: [], cardIdx: [] }; sh.wantMoney = ""; renderSheet(); };
  const prev = (inp, out) => {
    const v = parseMoney(inp.value);
    out.textContent = inp.value ? (isNaN(v) ? "Không hiểu số tiền này." : v % 10 ? "Phải là bội số của 10k." : `= ${fmt(v)}`) : "";
    out.classList.toggle("bad", isNaN(v) || v % 10 !== 0);
  };
  $("#tgive").oninput = (e) => { sh.giveMoney = e.target.value; prev(e.target, $("#tgivep")); };
  $("#twant").oninput = (e) => { sh.wantMoney = e.target.value; prev(e.target, $("#twantp")); };
  prev($("#tgive"), $("#tgivep")); prev($("#twant"), $("#twantp"));
  document.querySelectorAll("#sheet-root [data-side]").forEach((cb) => (cb.onchange = () => {
    const side = sh[cb.dataset.side];
    if (cb.dataset.prop) {
      const i = Number(cb.dataset.prop);
      side.props = cb.checked ? [...side.props, i] : side.props.filter((x) => x !== i);
    } else {
      const k = Number(cb.dataset.k);
      side.cardIdx = cb.checked ? [...side.cardIdx, k] : side.cardIdx.filter((x) => x !== k);
    }
  }));
  $("#tsend").onclick = () => {
    const gm = parseMoney(sh.giveMoney), wm = parseMoney(sh.wantMoney);
    if (isNaN(gm) || isNaN(wm) || gm % 10 || wm % 10) { toast("Số tiền chưa hợp lệ.", "err"); return; }
    const cardsOf = (pid, idx) => idx.map((k) => pl(pid).jailCards[k]).filter(Boolean);
    const give = { money: gm, props: sh.give.props, cards: cardsOf(S.you, sh.give.cardIdx) };
    const want = { money: wm, props: sh.want.props, cards: cardsOf(sh.to, sh.want.cardIdx) };
    if (!give.props.length && !want.props.length && !give.cards.length && !want.cards.length) { toast("Chọn ít nhất 1 ô đất hoặc 1 thẻ Ra tù.", "err"); return; }
    if (sh.counterOf) act({ type: "counterTrade", id: sh.counterOf, give, want });
    else act({ type: "proposeTrade", to: sh.to, give, want });
    closeSheet();
    S.tab = "trades"; renderTabs();
  };
}
function openTrade(to, prefill) {
  openSheet({ kind: "trade", to, give: { props: [], cardIdx: [] }, want: { props: [], cardIdx: [] }, giveMoney: "", wantMoney: "", ...prefill });
}

// ---------- Xử lý bấm nút (dùng chung) ----------
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a],[data-tab],[data-m]");
  if (!b || b.disabled) return;
  const g = S.g;
  if (b.dataset.tab && !b.dataset.a) { S.tab = b.dataset.tab; renderTabs(); return; }
  if (b.dataset.m) {
    const m = b.dataset.m;
    if (m === "copy") copyInvite();
    else if (m === "share") navigator.share?.({ title: "Cờ Tỷ Phú", url: inviteUrl(g.code) }).catch(() => {});
    else if (m === "result") openSheet({ kind: "over" });
    else if (m === "end") confirmSheet("Kết thúc ván ngay và tính điểm?", "Kết thúc ván", () => act({ type: "endGame" }));
    else if (m === "restart") { closeSheet(); act({ type: "restart" }); }
    else if (m === "resign") confirmSheet("Rời ván? Toàn bộ tài sản của bạn sẽ trả về Ngân hàng.", "Rời ván", () => act({ type: "resign" }), true);
    else if (m === "home") { closeSheet(); goHome(); }
    return;
  }
  const a = b.dataset.a;
  const sq = b.dataset.sq !== undefined ? Number(b.dataset.sq) : undefined;
  switch (a) {
    case "roll": case "buy": case "decline": case "endTurn": case "payJail": case "useJailCard": case "withdraw":
      act({ type: a }); break;
    case "bus": act({ type: "bus", choice: b.dataset.choice }); break;
    case "decide": act({ type: "decide", sq, choice: b.dataset.choice }); break;
    case "bid": act({ type: "bid", amount: Number(b.dataset.amt) }); break;
    case "bidcustom": openSheet({ kind: "bid" }); break;
    case "build": case "sell": act({ type: a, sq }); break;
    case "mortgage": confirmSheet(`Thế chấp ${BOARD[sq].name}?`, `Thế chấp, nhận ${fmt(mortgageValue(sq))}`, () => act({ type: "mortgage", sq })); break;
    case "unmortgage": act({ type: "unmortgage", sq }); break;
    case "cell": openSheet({ kind: "cell", i: sq }); break;
    case "tradefor": { const o = g.props[sq]?.owner; if (o) openTrade(o, { want: { props: [sq], cardIdx: [] }, focus: sq }); break; }
    case "tab": S.tab = b.dataset.tab; renderTabs(); $("#tabs")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }); break;
    case "bankrupt": confirmSheet("Tuyên bố phá sản?", "Phá sản", () => act({ type: "bankrupt" }), true); break;
    case "resign": confirmSheet("Rời ván? Toàn bộ tài sản của bạn sẽ trả về Ngân hàng.", "Rời ván", () => act({ type: "resign" }), true); break;
    case "result": openSheet({ kind: "over" }); break;
    case "trade": openTrade(b.dataset.to); break;
    case "accept": {
      const t = g.trades.find((x) => x.id === Number(b.dataset.id));
      if (!t) break;
      const mg = t.give.props.filter((i) => g.props[i]?.mortgaged);
      if (mg.length) openSheet({
        kind: "confirm", text: "Đồng ý giao dịch?", okLabel: "Đồng ý",
        detail: `Bạn sẽ nhận ${mg.length} ô đang thế chấp và phải chọn ngay với từng ô: giải chấp (trả giá thế chấp + 10%) hoặc giữ thế chấp (trả phí 10%).`,
        onOk: () => act({ type: "acceptTrade", id: t.id }),
      });
      else act({ type: "acceptTrade", id: t.id });
      break;
    }
    case "reject": act({ type: "rejectTrade", id: Number(b.dataset.id) }); break;
    case "cancel": act({ type: "cancelTrade", id: Number(b.dataset.id) }); break;
    case "counter": {
      const t = g.trades.find((x) => x.id === Number(b.dataset.id));
      if (!t) break;
      const idxOf = (pid, cards) => cards.map((c, k) => pl(pid).jailCards.indexOf(c));
      openTrade(t.from, {
        counterOf: t.id,
        give: { props: [...t.want.props], cardIdx: idxOf(S.you, t.want.cards) },
        want: { props: [...t.give.props], cardIdx: idxOf(t.from, t.give.cards) },
        giveMoney: t.want.money ? fmt(t.want.money).replace(",", ".") : "",
        wantMoney: t.give.money ? fmt(t.give.money).replace(",", ".") : "",
      });
      break;
    }
  }
});

document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.sheet) closeSheet(); });

// ---------- Khởi động ----------
(function init() {
  const sky = document.querySelector(".sky");
  if (sky) sky.innerHTML = sceneHTML();
  const code = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(code)) {
    S.prefill = code;
    if (store.get(tokenKey(code))) { connect(code); }
  }
  render();
})();
