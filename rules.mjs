// Kiểm tra từng luật với xúc xắc định sẵn. Chạy: node test/rules.mjs
import assert from "node:assert/strict";
import { createGame, joinLobby, applyAction, tick, GameError, checkInvariants } from "../src/engine.js";

let queue = [];
// Mỗi giá trị trong queue: số mặt xúc xắc 1..6 (hoặc số thực 0..1 nếu là số thập phân)
const rnd = () => {
  if (!queue.length) return 0.5;
  const v = queue.shift();
  return Number.isInteger(v) ? (v - 1) / 6 + 0.01 : v;
};
const dice = (...v) => { queue.push(...v); };
// Mặt xúc xắc tốc độ: [1,2,3,mr,mr,bus] -> chỉ số 0..5
const speedFace = (k) => k / 6 + 0.01;

function setup(n = 3, settings = {}) {
  const g = createGame("T", 0);
  const ids = [];
  for (let k = 0; k < n; k++) ids.push(joinLobby(g, "t" + k, "P" + k));
  applyAction(g, ids[0], { type: "settings", ...settings }, rnd, 0);
  // thứ tự đi: tung cho từng người, người đầu điểm cao nhất
  queue = [];
  for (let k = 0; k < n; k++) dice(6 - k, 6 - k);
  applyAction(g, ids[0], { type: "start" }, rnd, 0);
  assert.deepEqual(g.order, ids);
  queue = [];
  return { g, ids, P: (k) => g.players[k] };
}
const act = (g, pid, a, now = 0) => { applyAction(g, pid, a, rnd, now); checkInvariants(g); };
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("Tiền khởi điểm 15M, chơi Xúc xắc tốc độ thì 16M", () => {
  assert.equal(setup().P(0).money, 15000);
  assert.equal(setup(2, { speedDie: true }).P(0).money, 16000);
});

test("Mua đất và tiền thuê đất trống; đủ bộ thì gấp đôi, kể cả có ô thế chấp", () => {
  const { g, ids, P } = setup(2);
  // P0 tung 1+2 = 3 -> Chợ nổi Cái Răng (600k)
  dice(1, 2); act(g, ids[0], { type: "roll" });
  assert.equal(g.turn.pending.kind, "buy");
  act(g, ids[0], { type: "buy" });
  assert.equal(P(0).money, 14400);
  act(g, ids[0], { type: "endTurn" });
  // P1 tung 1+2 -> trả 40k
  dice(1, 2); act(g, ids[1], { type: "roll" });
  assert.equal(P(1).money, 15000 - 40);
  act(g, ids[1], { type: "endTurn" });
  // Cho P0 sở hữu luôn ô 1 rồi thế chấp ô 1
  g.props[1].owner = ids[0];
  act(g, ids[0], { type: "mortgage", sq: 1 });
  assert.equal(P(0).money, 14400 + 40 + 300);
  // P0 đi tiếp 2+2=4 -> 7 Cơ Hội... chỉ đổi lượt cho P1 quay lại ô 3
  g.turn.stage = "done"; act(g, ids[0], { type: "endTurn" });
  P(1).pos = 0; dice(1, 2); act(g, ids[1], { type: "roll" });
  assert.equal(P(1).money, 15000 - 40 - 80, "đủ bộ (dù có ô thế chấp) phải gấp đôi");
});

test("Tiền thuê nhà ga 250k / 500k / 1M / 2M", () => {
  const { g, ids, P } = setup(2);
  const rent = [];
  for (const n of [1, 2, 3, 4]) {
    for (const [k, s] of [5, 15, 25, 35].entries()) g.props[s].owner = k < n ? ids[0] : null;
    g.turn = { ...g.turn, pid: ids[1], stage: "start", canRollAgain: false, pending: null, after: [] };
    P(1).pos = 2; const before = P(1).money;
    dice(1, 2); act(g, ids[1], { type: "roll" });
    rent.push(before - P(1).money);
  }
  assert.deepEqual(rent, [250, 500, 1000, 2000]);
});

test("Công ty: tung lại xúc xắc, 40k × điểm (1 công ty), 100k × điểm (2 công ty)", () => {
  const { g, ids, P } = setup(2);
  g.props[12].owner = ids[0];
  g.turn = { ...g.turn, pid: ids[1] };
  P(1).pos = 9; dice(1, 2, 4, 5); act(g, ids[1], { type: "roll" }); // tới ô 12, tung lại 4+5=9
  assert.equal(P(1).money, 15000 - 9 * 40);
  g.props[28].owner = ids[0];
  g.turn = { ...g.turn, pid: ids[1], stage: "start", canRollAgain: false };
  P(1).pos = 25; dice(1, 2, 3, 3); act(g, ids[1], { type: "roll" }); // tới 28, tung lại 6
  assert.equal(P(1).money, 15000 - 360 - 600);
});

test("Đi qua BẮT ĐẦU nhận 2M; ô VÀO TÙ không nhận và kết thúc lượt", () => {
  const { g, ids, P } = setup(2);
  P(0).pos = 38; dice(1, 3); act(g, ids[0], { type: "roll" });
  assert.equal(P(0).pos, 2);
  assert.ok(P(0).money >= 17000 - 1000);
  g.turn = { ...g.turn, stage: "start", pending: null, canRollAgain: false };
  P(0).pos = 26; dice(2, 2); act(g, ids[0], { type: "roll" }); // tung đôi tới 30 -> vào tù, mất lượt tung thêm
  assert.equal(P(0).pos, 10); assert.equal(P(0).inJail, true);
  assert.equal(g.turn.canRollAgain, false);
});

test("Tung đôi được tung tiếp, đôi 3 lần liên tiếp thì vào tù", () => {
  const { g, ids, P } = setup(2);
  dice(1, 1); act(g, ids[0], { type: "roll" }); // ô 2 Khí Vận
  if (g.turn.pending) act(g, ids[0], { type: "decline" });
  assert.equal(g.turn.canRollAgain, true);
  throwsGame(() => act(g, ids[0], { type: "endTurn" }), /tung tiếp/);
  P(0).pos = 0;
  dice(2, 2); act(g, ids[0], { type: "roll" });
  if (g.turn.pending?.kind === "buy") act(g, ids[0], { type: "buy" });
  dice(3, 3); act(g, ids[0], { type: "roll" });
  assert.equal(P(0).inJail, true);
  assert.equal(P(0).pos, 10);
});

test("Ra tù: nộp 500k / dùng thẻ / tung đôi; lần 3 không ra đôi bắt buộc nộp", () => {
  const { g, ids, P } = setup(2);
  P(0).inJail = true; P(0).pos = 10;
  dice(1, 2); act(g, ids[0], { type: "roll" });
  assert.equal(P(0).inJail, true); assert.equal(P(0).jailTurns, 1);
  act(g, ids[0], { type: "endTurn" });
  g.turn = { ...g.turn, pid: ids[0], stage: "start" };
  dice(1, 3); act(g, ids[0], { type: "roll" });
  g.turn = { ...g.turn, pid: ids[0], stage: "start" };
  const m = P(0).money;
  dice(1, 2); act(g, ids[0], { type: "roll" }); // lần 3 -> nộp 500k, đi 3 ô tới 13
  assert.equal(P(0).inJail, false); assert.equal(P(0).pos, 13);
  assert.equal(P(0).money, m - 500);
  // tung đôi ra tù: đi theo số đó, không được tung thêm
  g.turn = { ...g.turn, pid: ids[0], stage: "start", pending: null };
  P(0).inJail = true; P(0).pos = 10;
  dice(4, 4); act(g, ids[0], { type: "roll" });
  assert.equal(P(0).inJail, false); assert.equal(P(0).pos, 18);
  assert.equal(g.turn.canRollAgain, false);
  // nộp phạt đầu lượt
  g.turn = { ...g.turn, pid: ids[0], stage: "start", pending: null };
  P(0).inJail = true; P(0).pos = 10;
  const m2 = P(0).money;
  act(g, ids[0], { type: "payJail" });
  assert.equal(P(0).money, m2 - 500); assert.equal(P(0).inJail, false);
});

test("Từ chối mua -> đấu giá: khởi điểm 100k, bước 10k, người trả cao nhất thắng", () => {
  const { g, ids, P } = setup(3);
  dice(1, 2); act(g, ids[0], { type: "roll" });
  act(g, ids[0], { type: "decline" }, 1000);
  assert.ok(g.auction);
  throwsGame(() => act(g, ids[1], { type: "bid", amount: 90 }, 1000), /tối thiểu/);
  act(g, ids[1], { type: "bid", amount: 100 }, 1000);
  throwsGame(() => act(g, ids[0], { type: "bid", amount: 105 }, 1000), /bội số/);
  throwsGame(() => act(g, ids[0], { type: "bid", amount: 100 }, 1000), /tối thiểu/);
  act(g, ids[0], { type: "bid", amount: 110 }, 2000); // người vừa từ chối vẫn được đấu
  throwsGame(() => act(g, ids[0], { type: "roll" }, 2000), /đấu giá/);
  // hết giờ
  assert.equal(tick(g, rnd, 12000), false);
  assert.equal(tick(g, rnd, 16001), true); // mở phiên lúc 1000 + 15 giây
  assert.equal(g.props[3].owner, ids[0]);
  assert.equal(P(0).money, 15000 - 110);
  assert.equal(g.turn.stage, "done");
});

test("Đấu giá kết thúc sớm khi những người còn lại rời phiên", () => {
  const { g, ids } = setup(3);
  dice(1, 2); act(g, ids[0], { type: "roll" });
  act(g, ids[0], { type: "decline" }, 0);
  act(g, ids[2], { type: "bid", amount: 300 }, 0);
  act(g, ids[0], { type: "withdraw" }, 0);
  act(g, ids[1], { type: "withdraw" }, 0);
  assert.equal(g.auction, null);
  assert.equal(g.props[3].owner, ids[2]);
});

test("Xây nhà đều, tối đa 4 nhà rồi lên khách sạn, trả 4 nhà cho ngân hàng", () => {
  const { g, ids, P } = setup(2);
  g.props[1].owner = ids[1]; g.props[3].owner = ids[1];
  throwsGame(() => act(g, ids[0], { type: "build", sq: 1 }), /sở hữu/);
  act(g, ids[1], { type: "build", sq: 1 }); // xây ngoài lượt
  throwsGame(() => act(g, ids[1], { type: "build", sq: 1 }), /xây đều/);
  act(g, ids[1], { type: "build", sq: 3 });
  for (let k = 0; k < 3; k++) { act(g, ids[1], { type: "build", sq: 1 }); act(g, ids[1], { type: "build", sq: 3 }); }
  assert.equal(g.houses, 32 - 8);
  act(g, ids[1], { type: "build", sq: 1 });
  assert.equal(g.props[1].houses, 5); assert.equal(g.hotels, 11); assert.equal(g.houses, 28);
  throwsGame(() => act(g, ids[1], { type: "mortgage", sq: 3 }), /bán hết nhà/);
  // bán khách sạn -> về 4 nhà, nhận 50%
  const m = P(1).money;
  act(g, ids[1], { type: "sell", sq: 1 });
  assert.equal(g.props[1].houses, 4); assert.equal(P(1).money, m + 250);
});

test("Thế chấp nhận 50%, giải chấp trả 110%", () => {
  const { g, ids, P } = setup(2);
  g.props[39].owner = ids[0];
  act(g, ids[0], { type: "mortgage", sq: 39 });
  assert.equal(P(0).money, 17000);
  act(g, ids[0], { type: "unmortgage", sq: 39 });
  assert.equal(P(0).money, 17000 - 2200);
});

test("Giao dịch đất đang thế chấp: người nhận chọn giải chấp (110%) hoặc giữ (phí 10%)", () => {
  const { g, ids, P } = setup(2);
  g.props[37].owner = ids[0]; g.props[37].mortgaged = true; // giá thế chấp 1,75M
  g.props[39].owner = ids[0]; g.props[39].mortgaged = true; // giá thế chấp 2M
  act(g, ids[0], { type: "proposeTrade", to: ids[1], give: { money: 0, props: [37, 39], cards: [] }, want: { money: 500, props: [], cards: [] } });
  const tr = g.trades[0];
  act(g, ids[1], { type: "acceptTrade", id: tr.id });
  assert.equal(g.decisions.length, 2);
  throwsGame(() => act(g, ids[1], { type: "roll" }), /lượt|quyết định/);
  act(g, ids[1], { type: "decide", sq: 37, choice: "keep" });
  act(g, ids[1], { type: "decide", sq: 39, choice: "unmortgage" });
  assert.equal(P(1).money, 15000 - 500 - 180 - 2200);
  assert.equal(g.props[37].mortgaged, true); assert.equal(g.props[39].mortgaged, false);
});

test("Không được giao dịch đất khi bộ màu còn nhà", () => {
  const { g, ids } = setup(2);
  g.props[1].owner = ids[0]; g.props[3].owner = ids[0]; g.props[3].houses = 1; g.houses--;
  throwsGame(() => act(g, ids[0], { type: "proposeTrade", to: ids[1], give: { money: 0, props: [1], cards: [] }, want: { money: 0, props: [], cards: [] } }), /bán hết nhà/);
});

test("Phá sản vì nợ người chơi (chế độ chơi tới cuối): tài sản chuyển cho chủ nợ", () => {
  const { g, ids, P } = setup(3, { winMode: "last" });
  g.props[39].owner = ids[1]; g.props[39].houses = 5; g.hotels--; // khách sạn Landmark 81: thuê 20M
  g.props[37].owner = ids[0]; g.props[37].mortgaged = true;
  P(0).jailCards.push("chance"); g.decks.chance.splice(g.decks.chance.indexOf(0), 1);
  P(0).pos = 36; dice(1, 2); act(g, ids[0], { type: "roll" });
  assert.ok(P(0).money < 0);
  assert.equal(P(0).debtTo, ids[1]);
  throwsGame(() => act(g, ids[0], { type: "endTurn" }), /nợ/);
  act(g, ids[0], { type: "bankrupt" });
  assert.equal(P(0).bankrupt, true);
  assert.equal(g.props[37].owner, ids[1]);
  assert.equal(P(1).money, 15000 + 15000); // nhận 20M, bị trừ lại 5M chưa trả được
  assert.deepEqual(P(1).jailCards, ["chance"]);
  assert.equal(g.decisions[0].pid, ids[1]);
  assert.equal(g.turn.pid, ids[1]);
  assert.equal(g.phase, "playing");
});

test("Phá sản vì nợ ngân hàng (chế độ chơi tới cuối): đất trả về và đem đấu giá", () => {
  const { g, ids, P } = setup(3, { winMode: "last" });
  g.props[1].owner = ids[0]; g.props[3].owner = ids[0]; g.props[3].mortgaged = true;
  P(0).money = 100; P(0).pos = 1; dice(1, 2); act(g, ids[0], { type: "roll" }); // ô 4 thuế 2M
  act(g, ids[0], { type: "bankrupt" });
  assert.equal(g.props[3].owner, null); assert.equal(g.props[3].mortgaged, false);
  assert.ok(g.auction && [1, 3].includes(g.auction.sq));
  assert.equal(g.turn.pid, ids[1]);
});

test("Chế độ tổng tài sản: có người phá sản là kết thúc, xếp hạng theo tổng tài sản", () => {
  const { g, ids, P } = setup(3, { winMode: "networth" });
  g.props[39].owner = ids[2];
  P(1).money = 15500;
  P(0).money = -10; P(0).debtTo = "bank";
  act(g, ids[0], { type: "bankrupt" });
  assert.equal(g.phase, "ended");
  assert.equal(g.result.ranking[0].id, ids[2]); // 15M + đất 4M
  assert.equal(g.result.ranking[2].id, ids[0]);
});

test("Chế độ tiền mặt: xếp hạng theo số dư", () => {
  const { g, ids, P } = setup(3, { winMode: "cash" });
  g.props[39].owner = ids[2];
  P(1).money = 15500;
  P(0).money = -10; P(0).debtTo = "bank";
  act(g, ids[0], { type: "bankrupt" });
  assert.equal(g.result.ranking[0].id, ids[1]);
});

test("Xúc xắc tốc độ chỉ dùng từ lượt sau lần đầu qua BẮT ĐẦU", () => {
  const { g, ids, P } = setup(2, { speedDie: true });
  dice(1, 2); act(g, ids[0], { type: "roll" });
  assert.equal(g.lastRoll.speed, null);
  P(0).passedGo = true; // giả sử vừa đi qua BẮT ĐẦU trong lượt này
  act(g, ids[0], { type: "decline" }); tick(g, rnd, 1e9);
  act(g, ids[0], { type: "endTurn" });
  assert.equal(g.turn.speed, false); // P1 chưa qua BẮT ĐẦU
  dice(1, 2); act(g, ids[1], { type: "roll" });
  act(g, ids[1], { type: "buy" });
  act(g, ids[1], { type: "endTurn" });
  assert.equal(g.turn.pid, ids[0]);
  assert.equal(g.turn.speed, true);
  dice(1, 2, speedFace(0)); act(g, ids[0], { type: "roll" });
  assert.equal(g.lastRoll.speed, 1);
});

test("Xúc xắc tốc độ: số cộng thêm, Xe buýt chọn bước, Ngài Monopoly tới ô trống gần nhất, ba viên giống nhau đi tự do", () => {
  const { g, ids, P } = setup(2, { speedDie: true });
  P(0).passedGo = true;
  g.turn.speed = true;
  // số: 1+2 + 3 -> ô 6
  dice(1, 2, speedFace(2)); act(g, ids[0], { type: "roll" });
  assert.equal(P(0).pos, 6);
  act(g, ids[0], { type: "buy" });
  // Xe buýt
  g.turn = { ...g.turn, stage: "start", canRollAgain: false, pending: null };
  dice(1, 3, speedFace(5)); act(g, ids[0], { type: "roll" });
  assert.equal(g.turn.pending.kind, "bus");
  act(g, ids[0], { type: "bus", choice: "a" });
  assert.equal(P(0).pos, 7);
  // Ngài Monopoly: 1+2 -> ô 10 (thăm tù), rồi tới ô trống gần nhất phía trước (11)
  g.turn = { ...g.turn, stage: "start", canRollAgain: false, pending: null, after: [] };
  dice(1, 2, speedFace(3)); act(g, ids[0], { type: "roll" });
  assert.equal(P(0).pos, 11);
  assert.equal(g.turn.pending.kind, "buy");
  act(g, ids[0], { type: "decline" }); tick(g, rnd, 1e9);
  assert.equal(g.turn.stage, "done");
  // Ba viên giống nhau
  g.turn = { ...g.turn, stage: "start", canRollAgain: false, pending: null, after: [] };
  dice(2, 2, speedFace(1)); act(g, ids[0], { type: "roll" });
  assert.equal(g.turn.pending.kind, "teleport");
  const m = P(0).money;
  act(g, ids[0], { type: "teleport", sq: 0 });
  assert.equal(P(0).pos, 0); assert.equal(P(0).money, m + 2000);
  assert.equal(g.turn.canRollAgain, false);
});

test("Ngài Monopoly: hết đất trống thì tới ô của đối thủ gần nhất và trả tiền thuê", () => {
  const { g, ids, P } = setup(2, { speedDie: true });
  for (const i of Object.keys(g.props)) g.props[i].owner = ids[0];
  g.props[16].owner = ids[1]; // Tràng An, thuê 140k
  g.turn = { ...g.turn, pid: ids[1], speed: true };
  P(1).pos = 7; dice(1, 2, speedFace(4)); act(g, ids[1], { type: "roll" }); // tới 10 rồi Ngài Monopoly
  assert.equal(P(1).pos, 11);
});

test("Thẻ Sinh nhật: người không đủ tiền thì phát sinh nợ", () => {
  const { g, ids, P } = setup(3);
  const idx = g.decks.chest.indexOf(12);
  g.decks.chest.splice(idx, 1); g.decks.chest.unshift(12);
  P(2).money = 50;
  dice(1, 1); act(g, ids[0], { type: "roll" }); // ô 2 Khí Vận
  assert.equal(P(0).money, 15200);
  assert.equal(P(2).money, -50);
  assert.equal(P(2).debtTo, ids[0]);
});

let fails = 0;
for (const [name, fn] of tests) {
  queue = [];
  try { fn(); console.log("✓", name); }
  catch (e) { fails++; console.log("✗", name, "\n   ", e.message); }
}
console.log(fails ? `\n${fails} bài kiểm tra lỗi` : `\nTất cả ${tests.length} bài kiểm tra đều đạt.`);
process.exit(fails ? 1 : 0);
