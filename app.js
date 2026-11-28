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
    setTimeout(renderCenter, 6100);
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
      <div class="machine" aria-hidden="true">
        <div class="lcd"><div class="machine-balance">15M</div><div class="machine-caption">Số dư khởi điểm của mỗi người chơi</div></div>
        <div class="machine-keys"><span></span><span></span><span></span><span></span><span></span><span></span></div>
      </div>
      <h1>Cờ Tỷ Phú</h1>
      <p class="lead">Luật Ultimate Banking, bàn cờ địa danh Việt Nam. Tạo phòng, gửi link cho bạn bè, chơi ngay trên điện thoại.</p>
      ${S.homeMsg ? `<div class="home-msg">${esc(S.homeMsg)}</div>` : ""}
      ${connecting ? `<p>Đang vào phòng <b class="num">${esc(S.code)}</b>…</p>` : `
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
  </main>`;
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
      <div><div class="muted" style="color:#9fbcb7;font-size:13px">Phòng chờ</div><h1>Mã phòng</h1></div>
      <div class="lcd room-code">${esc(g.code)}</div>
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
            <span class="chip" style="background:${pcolor(x)}"></span>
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
      <div class="colors" role="group" aria-label="Màu quân cờ">
        ${COLORS.map((c, i) => `<button class="color-btn" style="background:${c}" data-color="${i}" aria-label="${COLOR_NAMES[i]}" aria-pressed="${p.color === i}" ${used.has(i) && p.color !== i ? "disabled" : ""}></button>`).join("")}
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
        : `<p style="text-align:center;color:#cfe0dc;margin:4px 0">Chờ chủ phòng bắt đầu ván…</p>`}
      <button class="btn btn-ghost" style="color:#cfe0dc" id="leave">Rời phòng</button>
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

const ICON = { go: "🏁", chest: "🎁", chance: "❓", tax: "💸", station: "🚆", parking: "🅿️", gotojail: "👮", jail: "" };

function ensureGameShell() {
  if ($("#board")) return;
  let cells = "";
  for (let i = 0; i < 40; i++) {
    const p = cellPos(i);
    cells += `<button class="cell side-${p.side}${p.corner ? " corner" : ""}" id="c${i}" data-cell="${i}" style="grid-row:${p.r};grid-column:${p.c}" aria-label="${esc(BOARD[i].name)}"></button>`;
  }
  $("#app").innerHTML = `
  <div class="game">
    <header class="topbar" id="topbar"></header>
    <div class="layout">
      <div class="board-wrap">
        <div class="board" id="board">${cells}<div class="center" id="center"></div></div>
      </div>
      <aside class="side">
        <div class="dock" id="dock"></div>
        <nav class="tabs" role="tablist" id="tabs"></nav>
        <div class="tabbody" id="tabbody"></div>
      </aside>
    </div>
  </div>`;
  $("#board").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cell]");
    if (!b) return;
    const i = Number(b.dataset.cell);
    const g = S.g;
    if (g?.turn?.pid === S.you && g.turn.pending?.kind === "teleport") {
      confirmSheet(`Đi tới ${BOARD[i].name}?`, "Đi tới đây", () => act({ type: "teleport", sq: i }));
      return;
    }
    openSheet({ kind: "cell", i });
  });
  $("#center").addEventListener("click", (e) => {
    if (e.target.closest(".card-pop")) { S.cardShowUntil = 0; renderCenter(); }
  });
}

function renderGame() {
  ensureGameShell();
  renderTop();
  renderBoard();
  renderCenter();
  renderDock();
  renderTabs();
  if (S.sheet && S.sheet.live) renderSheet();
  ensureForcedSheets();
}

function renderTop() {
  const g = S.g, p = me();
  $("#topbar").innerHTML = `
    <button class="code" id="tcode" title="Sao chép link mời">${esc(g.code)}</button>
    ${!S.connected ? `<span class="conn">Đang kết nối lại…</span>` : !p ? `<span class="conn" style="color:#cfe0dc">Bạn đang xem</span>` : ""}
    ${p ? `<div class="lcd mymoney ${p.money < 0 ? "neg" : ""}" title="Số dư của bạn">${fmt(p.money)}</div>` : `<span style="margin-left:auto"></span>`}
    <button class="menu-btn" id="menu" aria-label="Mở menu">⋯</button>`;
  $("#tcode").onclick = copyInvite;
  $("#menu").onclick = () => openSheet({ kind: "menu" });
}

function renderBoard() {
  const g = S.g;
  const byPos = {};
  const jailed = [];
  for (const p of g.players) {
    if (p.bankrupt) continue;
    if (p.inJail) jailed.push(p);
    else (byPos[p.pos] ||= []).push(p);
  }
  const curPos = g.turn ? pl(g.turn.pid)?.pos : null;
  const picking = g.turn?.pid === S.you && g.turn?.pending?.kind === "teleport";
  for (let i = 0; i < 40; i++) {
    const sq = BOARD[i], st = g.props[i];
    const el = $("#c" + i);
    let stripe = "", body = "", owner = "";
    if (sq.price) {
      const gc = GROUPS[sq.group].color;
      if (sq.type === "prop") {
        let houses = "";
        if (st?.houses === 5) houses = `<span class="hotel"></span>`;
        else for (let k = 0; k < (st?.houses || 0); k++) houses += `<span class="house"></span>`;
        stripe = `<div class="stripe" style="background:${gc}">${houses}</div>`;
        body = `<span class="nm">${esc(sq.short)}</span><span class="pr">${fmt(sq.price)}</span>`;
      } else {
        const ic = sq.type === "station" ? "🚆" : sq.index === 12 ? "💡" : "🚰";
        body = `<span class="ico">${ic}</span><span class="nm">${esc(sq.short)}</span><span class="pr">${fmt(sq.price)}</span>`;
      }
      if (st?.owner) owner = `<span class="owner" style="--owner:${pcolor(pl(st.owner))}"></span>`;
    } else if (sq.type === "go") {
      body = `<span class="ico">${ICON.go}</span><span class="nm">BẮT ĐẦU</span><span class="pr">nhận 2M</span>`;
    } else if (sq.type === "jail") {
      body = `<span class="nm" style="align-self:flex-start;margin:auto 0 6% 6%;text-align:left">Thăm<br>tù</span><div class="jail-box">${jailed.map((p) => `<span class="token${p.id === S.you ? " me" : ""}" style="background:${pcolor(p)}" title="${esc(p.name)}"></span>`).join("")}</div>`;
    } else if (sq.type === "tax") {
      body = `<span class="ico">${ICON.tax}</span><span class="nm">${esc(sq.short)}</span><span class="pr">${fmt(sq.amount)}</span>`;
    } else {
      body = `<span class="ico">${ICON[sq.type] || ""}</span><span class="nm">${esc(sq.short)}</span>`;
    }
    const toks = (byPos[i] || []).map((p) => `<span class="token${p.id === S.you ? " me" : ""}" style="background:${pcolor(p)}" title="${esc(p.name)}"></span>`).join("");
    el.innerHTML = `${stripe}<div class="body">${body}</div>${owner}${toks ? `<div class="tokens">${toks}</div>` : ""}`;
    el.classList.toggle("mortgaged", !!st?.mortgaged);
    el.classList.toggle("here", curPos === i && !pl(g.turn?.pid)?.inJail);
    el.classList.toggle("pick", picking);
  }
}

function dieHTML(n) {
  const pips = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }[n] || [];
  const dots = pips.map((k) => `<i style="left:${25 + ((k - 1) % 3) * 25}%;top:${25 + Math.floor((k - 1) / 3) * 25}%"></i>`).join("");
  return `<span class="die" role="img" aria-label="Xúc xắc ${n}">${dots}</span>`;
}
function speedHTML(s) {
  if (s === null || s === undefined) return "";
  if (s === "bus") return `<span class="die speed sym" title="Xe buýt">🚌</span>`;
  if (s === "mr") return `<span class="die speed sym" title="Ngài Monopoly">🎩</span>`;
  return `<span class="die speed">${s}</span>`;
}

function renderCenter() {
  const g = S.g;
  if (!g || !$("#center")) return;
  const cur = g.turn ? pl(g.turn.pid) : null;
  let top = "", mid = "", tick = "";
  if (g.phase === "ended") {
    const w = g.result.ranking[0];
    top = `<span>Kết thúc ván</span>`;
    mid = `<div class="bank-big">${esc(w.name)}</div><div class="bank-sub">thắng với ${g.result.mode === "cash" ? "số dư" : "tổng tài sản"} ${fmt(g.result.mode === "cash" ? w.cash : w.worth)}</div>`;
  } else if (g.auction) {
    const a = g.auction;
    top = `<span class="who">Đấu giá: ${esc(BOARD[a.sq].short)}</span><span class="countdown" data-ends="${a.endsAt}">--</span>`;
    mid = `<div class="bank-big">${a.high ? fmt(a.high) : "Chưa ai trả"}</div><div class="bank-sub">${a.bidder ? esc(pl(a.bidder)?.name) + " đang dẫn" : `Giá khởi điểm ${fmt(AUCTION_START)}`}</div>`;
  } else {
    top = `<span class="who">Lượt: ${esc(cur?.name || "")}</span><span>${cur ? fmt(cur.money) : ""}</span>`;
    const r = g.lastRoll;
    mid = r ? `<div class="dice ${S.animateDice && !reduceMotion ? "roll" : ""}">${dieHTML(r.dice[0])}${dieHTML(r.dice[1])}${speedHTML(r.speed)}</div>` : `<div class="dice"><span class="bank-sub">Chưa tung xúc xắc</span></div>`;
  }
  S.animateDice = false;
  const last = g.log[g.log.length - 1];
  tick = last ? esc(last.text) : "";
  const showCard = g.lastCard && Date.now() < S.cardShowUntil;
  $("#center").innerHTML = `
    <div class="board-title">CỜ TỶ PHÚ</div>
    <div class="bank">
      <div class="lcd">
        <div class="bank-top">${top}</div>
        ${mid}
        <div class="ticker">${tick}</div>
      </div>
      <div class="bank-keys" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>
    </div>
    ${showCard ? `<div class="card-pop" role="dialog" aria-label="Thẻ bài"><div class="card">
      <div class="deck ${g.lastCard.deck}">${g.lastCard.deck === "chance" ? "❓ Cơ Hội" : "🎁 Khí Vận"}</div>
      <p>${esc(g.lastCard.text)}</p>
      <small>${esc(pl(g.lastCard.pid)?.name || "")} rút thẻ. Chạm để đóng.</small>
    </div></div>` : ""}`;
  updateCountdowns();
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
      items.push(`<div class="dock-item"><p><span class="chip" style="display:inline-block;vertical-align:-3px;width:14px;height:14px;background:${pcolor(c)}"></span> Đang chờ <b>${esc(c?.name)}</b>${what}…</p><p class="muted" style="font-size:13px">Trong lúc chờ, bạn vẫn xây nhà, thế chấp và giao dịch được.</p></div>`);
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
      <span class="chip" style="background:${pcolor(p)}"></span>
      <span class="pname">${esc(p.name)}${p.id === S.you ? " (bạn)" : ""} <span class="dot ${online.has(p.id) ? "on" : ""}" style="display:inline-block;vertical-align:1px"></span></span>
      <span class="money ${p.money < 0 ? "neg" : ""}">${fmt(p.money)}</span>
      <div class="meta">
        <span>Tổng tài sản ${fmt(netWorth(p))}</span>
        <span class="mini">${owned.map((i) => `<i class="${g.props[i].mortgaged ? "mg" : ""}" style="background:${GROUPS[BOARD[i].group].color}" title="${esc(BOARD[i].name)}"></i>`).join("")}</span>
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
    return [1, 2, 3, 4].map((k) => `<tr class="${n === k ? "cur" : ""}"><td>Chủ có ${k} nhà ga</td><td>${fmt(STATION_RENT[k])}</td></tr>`).join("");
  }
  const n = st?.owner ? GROUP_MEMBERS.util.filter((j) => S.g.props[j].owner === st.owner).length : 0;
  return `<tr class="${n === 1 ? "cur" : ""}"><td>Chủ có 1 công ty</td><td>40k × điểm</td></tr><tr class="${n === 2 ? "cur" : ""}"><td>Chủ có 2 công ty</td><td>100k × điểm</td></tr>`;
}

function sheetCell(i) {
  const sq = BOARD[i], g = S.g, st = g.props[i];
  const here = g.players.filter((p) => !p.bankrupt && p.pos === i && !(i === 10 && p.inJail)).map((p) => esc(p.name));
  let body = "";
  if (sq.price) {
    const color = GROUPS[sq.group].color;
    const owner = st?.owner ? pl(st.owner) : null;
    body = `<div class="deed">
      <div class="deed-top" style="background:${color}"><small>Thẻ quyền sở hữu, nhóm ${GROUPS[sq.group].name.toLowerCase()}</small><b>${esc(sq.name)}</b></div>
      <table>${rentRows(i)}
        <tr><td>Giá mua</td><td>${fmt(sq.price)}</td></tr>
        <tr><td>Giá trị thế chấp</td><td>${fmt(mortgageValue(i))}</td></tr>
        <tr><td>Giải chấp</td><td>${fmt(unmortgageCost(i))}</td></tr>
      </table>
      ${sq.type === "util" ? `<div class="note">Khi dừng ở đây, người dừng tung lại 2 xúc xắc để tính tiền thuê.</div>` : ""}
      ${sq.type === "prop" ? `<div class="note">Sở hữu đủ bộ màu thì tiền thuê đất trống được nhân đôi.</div>` : ""}
    </div>
    <p>${owner ? `Chủ: <b>${esc(owner.name)}</b>${st.houses === 5 ? " · có khách sạn" : st.houses ? ` · ${st.houses} nhà` : ""}${st.mortgaged ? " · <b>đang thế chấp</b>" : ""}` : "Chưa có chủ (thuộc Ngân hàng)."}</p>`;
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
  return `<div class="sheet-head"><h2>${sh.counterOf ? "Trả giá lại" : "Đề nghị giao dịch"}</h2><button class="x" data-close aria-label="Đóng">✕</button></div>
    <div class="builder">
      ${sh.counterOf ? `<p class="muted" style="margin:0">Gửi lại cho <b>${esc(partner.name)}</b>. Đề nghị cũ sẽ được thay bằng đề nghị này.</p>` : `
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
  const code = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(code)) {
    S.prefill = code;
    if (store.get(tokenKey(code))) { connect(code); }
  }
  render();
})();
