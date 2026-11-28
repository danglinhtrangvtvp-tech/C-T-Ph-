// Chạy thử nhiều người chơi thật qua mạng với `wrangler dev` (mặc định http://localhost:8787).
// Chạy: node test/e2e.mjs [base_url]
const BASE = process.argv[2] || "http://localhost:8787";
const WS = BASE.replace(/^http/, "ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(code, name) {
  const token = crypto.randomUUID() + crypto.randomUUID();
  const ws = new WebSocket(`${WS}/ws/${code}`);
  const c = { ws, token, name, state: null, you: null, errors: [], msgs: 0 };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    c.msgs++;
    if (m.type === "state") { c.state = m.state; c.you = m.you; }
    if (m.type === "error" || m.type === "fatal") c.errors.push(m.msg);
  };
  c.ready = new Promise((r) => (ws.onopen = r));
  c.hello = () => ws.send(JSON.stringify({ type: "hello", token: c.token, name, join: true }));
  c.act = (action) => ws.send(JSON.stringify({ type: "act", action }));
  return c;
}

const res = await fetch(`${BASE}/api/new`, { method: "POST" });
const { code } = await res.json();
console.log("Phòng:", code);

const a = client(code, "An"), b = client(code, "Bình"), c = client(code, "Chi");
await Promise.all([a.ready, b.ready, c.ready]);
a.hello(); await sleep(200); b.hello(); c.hello(); await sleep(500);
console.log("Người trong phòng:", a.state.players.map((p) => p.name).join(", "), "| chủ phòng:", a.state.hostId === a.you);
console.log("Đang online:", a.state.online.length);

b.act({ type: "start" }); await sleep(300);
console.log("Người không phải chủ phòng bấm bắt đầu ->", b.errors.at(-1));
a.act({ type: "settings", speedDie: true, winMode: "cash" });
a.act({ type: "start" }); await sleep(500);
console.log("Giai đoạn:", a.state.phase, "| tiền:", a.state.players.map((p) => p.money).join(","), "| thứ tự:", a.state.order.join(","));
console.log("Bộ bài có lộ thứ tự không?", JSON.stringify(a.state).includes('"decks"') ? "CÓ (lỗi)" : "không", "| token lộ?", JSON.stringify(a.state).includes(a.token) ? "CÓ (lỗi)" : "không");

const byId = { [a.you]: a, [b.you]: b, [c.you]: c };
// Chơi vài lượt: người tới lượt tung, mua nếu được, kết thúc lượt
for (let k = 0; k < 12; k++) {
  const s = a.state;
  if (s.phase !== "playing") break;
  const cur = byId[s.turn.pid];
  if (s.auction) { cur.act({ type: "bid", amount: (s.auction.high || 90) + 10 }); await sleep(200); for (const x of [a, b, c]) if (x !== cur) x.act({ type: "withdraw" }); await sleep(300); continue; }
  if (s.turn.pending?.kind === "buy") { cur.act({ type: "buy" }); await sleep(250); continue; }
  if (s.turn.pending?.kind === "bus") { cur.act({ type: "bus", choice: "sum" }); await sleep(250); continue; }
  if (s.turn.pending?.kind === "teleport") { cur.act({ type: "teleport", sq: 39 }); await sleep(250); continue; }
  if (s.turn.stage === "start" || s.turn.canRollAgain) { cur.act({ type: "roll" }); await sleep(250); continue; }
  cur.act({ type: "endTurn" }); await sleep(250);
}
console.log("Nhật ký gần nhất:\n  " + a.state.log.slice(-8).map((l) => l.text).join("\n  "));

// Vào lại sau khi mất kết nối (giữ token)
b.ws.close(); await sleep(400);
console.log("Sau khi Bình mất kết nối, online:", a.state.online.length);
const b2 = client(code, "Bình"); b2.token = b.token; await b2.ready; b2.hello(); await sleep(400);
console.log("Bình vào lại, nhận lại đúng ghế:", b2.you === b.you, "| online:", a.state.online.length);

// Người lạ vào khi ván đã bắt đầu -> chế độ xem
const d = client(code, "Dũng"); await d.ready; d.hello(); await sleep(400);
console.log("Người vào muộn xem được ván:", !!d.state, "| là người chơi:", d.you !== null);

// Phòng không tồn tại
const x = client("ZZZZZZ", "X"); await sleep(500);
console.log("Phòng sai mã ->", x.errors[0]);

console.log("Lỗi nhận được:", [...new Set([...a.errors, ...b.errors, ...c.errors, ...b2.errors])]);
for (const k of [a, b2, c, d]) k.ws.close();
process.exit(0);
