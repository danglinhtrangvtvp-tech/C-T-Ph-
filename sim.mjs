// Mô phỏng ngẫu nhiên hàng loạt ván để bắt lỗi luật và lỗi bất biến.
// Chạy: node test/sim.mjs [số_ván]
import { createGame, joinLobby, applyAction, tick, checkInvariants, GameError, netWorth } from "../src/engine.js";
import { BUYABLE, BOARD } from "../public/data.js";

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const games = Number(process.argv[2] || 300);
const stats = { ended: 0, capped: 0, steps: 0, errors: {}, reasons: {}, auctions: 0, trades: 0, hotels: 0, teleports: 0, bus: 0, mr: 0 };

for (let seed = 1; seed <= games; seed++) {
  const rnd = mulberry32(seed);
  const bot = mulberry32(seed * 7919);
  const pick = (arr) => arr[Math.floor(bot() * arr.length)];
  let now = 1_000_000;
  let g = createGame("TEST", now);
  const n = 2 + Math.floor(bot() * 5);
  const ids = [];
  for (let k = 0; k < n; k++) ids.push(joinLobby(g, "tok" + k, "Bot " + k));
  const mode = pick(["networth", "cash", "last", "last"]);
  const speed = bot() < 0.5;
  applyAction(g, ids[0], { type: "settings", speedDie: speed, winMode: mode }, rnd, now);
  applyAction(g, ids[0], { type: "start" }, rnd, now);

  const tryAct = (pid, act) => {
    const draft = structuredClone(g);
    try {
      applyAction(draft, pid, act, rnd, now);
      checkInvariants(draft);
      g = draft;
      return true;
    } catch (e) {
      if (e instanceof GameError) { stats.errors[e.message] = (stats.errors[e.message] || 0) + 1; return false; }
      console.error("SEED", seed, "ACTION", JSON.stringify(act), "BY", pid);
      throw e;
    }
  };

  let steps = 0;
  while (g.phase === "playing" && steps < 4000) {
    steps++;
    now += 500 + Math.floor(bot() * 2000);
    const alive = g.players.filter((p) => !p.bankrupt);
    const rand = pick(alive);

    // Báo thức đấu giá
    if (g.auction) {
      stats.auctions++;
      const r = bot();
      if (r < 0.35) { const a = g.auction; tryAct(rand.id, { type: "bid", amount: a.high ? a.high + 10 * (1 + Math.floor(bot() * 20)) : 100 + 10 * Math.floor(bot() * 50) }); }
      else if (r < 0.6) tryAct(rand.id, { type: "withdraw" });
      else { now += 16000; const d = structuredClone(g); if (tick(d, rnd, now)) { checkInvariants(d); g = d; } }
      continue;
    }
    // Quyết định đất thế chấp
    if (g.decisions.length) {
      const d = g.decisions[0];
      tryAct(d.pid, { type: "decide", sq: d.sq, choice: bot() < 0.5 ? "keep" : "unmortgage" }) || tryAct(d.pid, { type: "decide", sq: d.sq, choice: "keep" });
      continue;
    }
    // Hành động phụ ngẫu nhiên của bất kỳ ai
    if (bot() < 0.25) {
      const mine = BUYABLE.filter((i) => g.props[i].owner === rand.id);
      const r = bot();
      if (mine.length) {
        const i = pick(mine);
        if (r < 0.4) { if (tryAct(rand.id, { type: "build", sq: i }) && g.props[i].houses === 5) stats.hotels++; }
        else if (r < 0.5) tryAct(rand.id, { type: "sell", sq: i });
        else if (r < 0.6) tryAct(rand.id, { type: "mortgage", sq: i });
        else if (r < 0.75) tryAct(rand.id, { type: "unmortgage", sq: i });
      }
      if (r >= 0.75 && r < 0.88) {
        const other = pick(alive.filter((p) => p.id !== rand.id));
        if (other) {
          const theirs = BUYABLE.filter((i) => g.props[i].owner === other.id);
          tryAct(rand.id, { type: "proposeTrade", to: other.id, give: { money: 10 * Math.floor(bot() * 100), props: mine.length && bot() < 0.5 ? [pick(mine)] : [], cards: rand.jailCards.length && bot() < 0.3 ? [rand.jailCards[0]] : [] }, want: { money: 0, props: theirs.length ? [pick(theirs)] : [], cards: [] } });
        }
      }
      if (r >= 0.88 && g.trades.length) {
        const tr = pick(g.trades);
        const rr = bot();
        if (rr < 0.5) { if (tryAct(tr.to, { type: "acceptTrade", id: tr.id })) stats.trades++; }
        else if (rr < 0.8) tryAct(tr.to, { type: "rejectTrade", id: tr.id });
        else tryAct(tr.from, { type: "cancelTrade", id: tr.id });
      }
      continue;
    }
    // Người đang nợ (bất kỳ ai)
    const debtor = alive.find((p) => p.money < 0);
    if (debtor) {
      const mine = BUYABLE.filter((i) => g.props[i].owner === debtor.id);
      const withHouse = mine.filter((i) => g.props[i].houses > 0);
      const ok = (withHouse.length && withHouse.some((i) => tryAct(debtor.id, { type: "sell", sq: i })))
        || mine.some((i) => tryAct(debtor.id, { type: "mortgage", sq: i }));
      if (!ok) tryAct(debtor.id, { type: "bankrupt" });
      continue;
    }
    const t = g.turn;
    const cur = g.players.find((p) => p.id === t.pid);
    if (t.pending?.kind === "buy") { tryAct(cur.id, { type: bot() < 0.7 ? "buy" : "decline" }); continue; }
    if (t.pending?.kind === "bus") { stats.bus++; tryAct(cur.id, { type: "bus", choice: pick(["a", "b", "sum"]) }); continue; }
    if (t.pending?.kind === "teleport") { stats.teleports++; tryAct(cur.id, { type: "teleport", sq: Math.floor(bot() * 40) }); continue; }
    if (t.stage === "start" && cur.inJail && bot() < 0.3) { tryAct(cur.id, { type: cur.jailCards.length ? "useJailCard" : "payJail" }); continue; }
    if (t.stage === "start" || t.canRollAgain) {
      if (t.after.includes("mr")) stats.mr++;
      tryAct(cur.id, { type: "roll" });
      if (g.turn && g.turn.after?.includes("mr")) stats.mr++;
      continue;
    }
    if (bot() < 0.002) { tryAct(cur.id, { type: "resign" }); continue; }
    tryAct(cur.id, { type: "endTurn" });
  }
  stats.steps += steps;
  if (g.phase === "ended") { stats.ended++; stats.reasons[g.result.reason] = (stats.reasons[g.result.reason] || 0) + 1; }
  else stats.capped++;
}

const topErrors = Object.entries(stats.errors).sort((a, b) => b[1] - a[1]).slice(0, 25);
console.log(JSON.stringify({ ...stats, errors: undefined }, null, 1));
console.log("Lỗi hợp lệ (bị luật chặn) thường gặp:");
for (const [m, c] of topErrors) console.log(String(c).padStart(7), m);
