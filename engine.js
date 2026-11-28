// Bộ luật Cờ Tỷ Phú (Monopoly Ultimate Banking + Xúc xắc tốc độ).
// Mọi hàm ở đây chạy trên máy chủ, sửa trực tiếp object trạng thái `g`.
// Gọi applyAction trên một BẢN SAO trạng thái; nếu ném GameError thì bỏ bản sao đó.

import {
  BOARD, GROUPS, GROUP_MEMBERS, BUYABLE, STATIONS, UTILS, STATION_RENT, UTIL_MULT,
  CHANCE_CARDS, CHEST_CARDS, START_MONEY, SPEED_BONUS, GO_SALARY, JAIL_FINE,
  AUCTION_START, AUCTION_STEP, HOUSE_STOCK, HOTEL_STOCK, MAX_PLAYERS, MIN_PLAYERS,
  JAIL_POS, COLORS, fmt,
} from "../public/data.js";

export class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };

const AUCTION_FIRST_MS = 15000; // thời gian chờ ban đầu của phiên đấu giá
const AUCTION_BID_MS = 10000;   // mỗi lần trả giá, đồng hồ đặt lại 10 giây
const LOG_MAX = 200;
const SPEED_FACES = [1, 2, 3, "mr", "mr", "bus"];

const ceil10 = (x) => Math.ceil(x / 10) * 10;
const mortgageValue = (i) => BOARD[i].price / 2;
const unmortgageCost = (i) => ceil10(mortgageValue(i) * 1.1);
const transferFee = (i) => ceil10(mortgageValue(i) * 0.1);

// ---------- Khởi tạo ----------

export function createGame(code, now) {
  return {
    code,
    phase: "lobby",
    hostId: null,
    createdAt: now,
    settings: { speedDie: false, winMode: "networth" },
    players: [],
    order: [],
    turn: null,
    props: {},
    houses: HOUSE_STOCK,
    hotels: HOTEL_STOCK,
    decks: { chance: [], chest: [] },
    auction: null,
    auctionQueue: [],
    trades: [],
    decisions: [],
    log: [],
    seq: 0,
    lastRoll: null,
    lastCard: null,
    result: null,
    nextId: 1,
    secret: { tokens: {} }, // token -> playerId (không bao giờ gửi cho người chơi)
  };
}

// Trạng thái gửi cho trình duyệt: bỏ token và thứ tự bộ bài.
export function publicView(g) {
  const { secret, decks, ...rest } = g;
  return { ...rest, deckSize: { chance: decks.chance.length, chest: decks.chest.length } };
}

export function playerIdForToken(g, token) {
  return g.secret.tokens[token] || null;
}

// ---------- Tiện ích ----------

const player = (g, id) => g.players.find((p) => p.id === id);
const active = (g) => g.players.filter((p) => !p.bankrupt);
const pname = (g, id) => (id ? player(g, id)?.name ?? "?" : "Ngân hàng");

function log(g, text) {
  g.seq++;
  g.log.push({ seq: g.seq, text });
  if (g.log.length > LOG_MAX) g.log.splice(0, g.log.length - LOG_MAX);
}

function d6(rnd) { return 1 + Math.floor(rnd() * 6); }

function shuffle(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function ownsGroup(g, pid, group) {
  return GROUP_MEMBERS[group].every((i) => g.props[i].owner === pid);
}
function groupHasBuildings(g, group) {
  return GROUP_MEMBERS[group].some((i) => g.props[i].houses > 0);
}

export function netWorth(g, p) {
  let v = p.money;
  for (const i of BUYABLE) {
    const st = g.props[i];
    if (!st || st.owner !== p.id) continue;
    v += st.mortgaged ? BOARD[i].price - mortgageValue(i) : BOARD[i].price;
    if (st.houses) v += st.houses * GROUPS[BOARD[i].group].house;
  }
  return v;
}

// Trả tiền. toId = null nghĩa là trả Ngân hàng. Cho phép số dư âm (đang nợ).
function pay(g, p, amount, toId) {
  if (amount <= 0) return;
  p.money -= amount;
  if (toId) player(g, toId).money += amount;
  if (p.money < 0 && !p.debtTo) p.debtTo = toId || "bank";
}

function receive(g, p, amount) {
  p.money += amount;
}

function normalizeDebts(g) {
  for (const p of g.players) {
    if (p.money >= 0) p.debtTo = null;
    else if (!p.debtTo) p.debtTo = "bank";
  }
}

function passGo(g, p) {
  receive(g, p, GO_SALARY);
  p.passedGo = true;
  log(g, `${p.name} đi qua BẮT ĐẦU, nhận ${fmt(GO_SALARY)}.`);
}

function moveBy(g, p, steps) {
  let pos = p.pos + steps;
  if (pos >= 40) { pos -= 40; passGo(g, p); }
  p.pos = pos;
}

// Đi tiến tới ô dest; nếu phải vòng qua ô BẮT ĐẦU thì nhận lương.
function moveForwardTo(g, p, dest) {
  if (dest === p.pos) return;
  if (dest < p.pos) passGo(g, p);
  p.pos = dest;
}

function newTurn(g, pid) {
  const p = player(g, pid);
  return {
    pid,
    stage: "start",      // start: chưa tung | moving: đang xử lý | done: có thể kết thúc lượt
    doubles: 0,
    canRollAgain: false,
    pending: null,       // {kind:'buy'|'bus'|'teleport', ...}
    after: [],           // việc còn lại sau khi xử lý ô (vd. 'mr' = Ngài Monopoly)
    speed: !!(g.settings.speedDie && p.passedGo),
  };
}

function isCurrent(g, p) {
  return g.turn && g.turn.pid === p.id;
}

// ---------- Phòng chờ ----------

export function joinLobby(g, token, name) {
  if (g.phase !== "lobby") fail("Ván đã bắt đầu, bạn chỉ có thể xem.");
  if (g.players.length >= MAX_PLAYERS) fail("Phòng đã đủ 6 người.");
  const used = new Set(g.players.map((p) => p.color));
  const color = COLORS.findIndex((_, i) => !used.has(i));
  const id = "p" + g.nextId++;
  g.players.push({
    id, name: cleanName(name) || `Người chơi ${g.players.length + 1}`, color,
    money: 0, pos: 0, inJail: false, jailTurns: 0, jailCards: [],
    bankrupt: false, passedGo: false, debtTo: null,
  });
  g.secret.tokens[token] = id;
  if (!g.hostId) g.hostId = id;
  log(g, `${pname(g, id)} đã vào phòng.`);
  return id;
}

function cleanName(s) {
  return String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);
}

function removeFromLobby(g, id) {
  g.players = g.players.filter((p) => p.id !== id);
  for (const [t, pid] of Object.entries(g.secret.tokens)) if (pid === id) delete g.secret.tokens[t];
  if (g.hostId === id) g.hostId = g.players[0]?.id || null;
}

function orderByRoll(g, ids, rnd, depth = 0) {
  const rolls = ids.map((id) => ({ id, r: d6(rnd) + d6(rnd) }));
  if (depth === 0) log(g, "Tung xúc xắc chọn người đi trước: " + rolls.map((x) => `${pname(g, x.id)} ${x.r}`).join(", ") + ".");
  else log(g, "Tung lại vì bằng điểm: " + rolls.map((x) => `${pname(g, x.id)} ${x.r}`).join(", ") + ".");
  const byScore = {};
  for (const x of rolls) (byScore[x.r] ||= []).push(x.id);
  const scores = Object.keys(byScore).map(Number).sort((a, b) => b - a);
  const out = [];
  for (const s of scores) {
    const group = byScore[s];
    out.push(...(group.length > 1 && depth < 10 ? orderByRoll(g, group, rnd, depth + 1) : group));
  }
  return out;
}

function startGame(g, rnd) {
  if (g.players.length < MIN_PLAYERS) fail("Cần ít nhất 2 người chơi.");
  const money = START_MONEY + (g.settings.speedDie ? SPEED_BONUS : 0);
  for (const p of g.players) {
    Object.assign(p, { money, pos: 0, inJail: false, jailTurns: 0, jailCards: [], bankrupt: false, passedGo: false, debtTo: null });
  }
  g.props = {};
  for (const i of BUYABLE) g.props[i] = { owner: null, houses: 0, mortgaged: false };
  g.houses = HOUSE_STOCK;
  g.hotels = HOTEL_STOCK;
  g.decks = {
    chance: shuffle([...CHANCE_CARDS.keys()], rnd),
    chest: shuffle([...CHEST_CARDS.keys()], rnd),
  };
  g.auction = null; g.auctionQueue = []; g.trades = []; g.decisions = []; g.result = null;
  g.lastRoll = null; g.lastCard = null;
  g.phase = "playing";
  const modeText = { networth: "tổng tài sản", cash: "tiền mặt", last: "người trụ lại cuối cùng" }[g.settings.winMode];
  log(g, `Ván đấu bắt đầu! Mỗi người có ${fmt(money)}. ${g.settings.speedDie ? "Có dùng Xúc xắc tốc độ. " : ""}Cách tính thắng: ${modeText}.`);
  g.order = orderByRoll(g, g.players.map((p) => p.id), rnd);
  g.turn = newTurn(g, g.order[0]);
  log(g, `Lượt của ${pname(g, g.order[0])}.`);
}

// ---------- Ô bàn cờ ----------

function rentFor(g, i, opts) {
  const sq = BOARD[i], st = g.props[i];
  if (sq.type === "prop") {
    if (st.houses > 0) return sq.rent[st.houses];
    return ownsGroup(g, st.owner, sq.group) ? sq.rent[0] * 2 : sq.rent[0];
  }
  if (sq.type === "station") {
    const n = STATIONS.filter((j) => g.props[j].owner === st.owner).length;
    return STATION_RENT[n] * (opts.doubleStation ? 2 : 1);
  }
  return 0;
}

function land(g, p, opts = {}, rnd) {
  const i = p.pos, sq = BOARD[i];
  switch (sq.type) {
    case "prop": case "station": case "util": {
      const st = g.props[i];
      if (!st.owner) {
        if (p.money >= sq.price) {
          g.turn.pending = { kind: "buy", sq: i };
          log(g, `${p.name} dừng ở ${sq.name} (chưa có chủ, giá ${fmt(sq.price)}).`);
        } else {
          log(g, `${p.name} dừng ở ${sq.name} nhưng không đủ tiền mua. Mở đấu giá.`);
          startAuction(g, i, opts.now);
        }
        return;
      }
      if (st.owner === p.id) { log(g, `${p.name} dừng ở ${sq.name} của chính mình.`); return; }
      if (st.mortgaged) { log(g, `${p.name} dừng ở ${sq.name} đang thế chấp, không phải trả tiền thuê.`); return; }
      let rent;
      if (sq.type === "util") {
        const a = d6(rnd), b = d6(rnd);
        const n = UTILS.filter((j) => g.props[j].owner === st.owner).length;
        const mult = opts.utilTen ? 100 : UTIL_MULT[n];
        rent = (a + b) * mult;
        log(g, `${p.name} dừng ở ${sq.name}, tung lại xúc xắc được ${a}+${b}=${a + b}, tiền thuê ${a + b} × ${fmt(mult)} = ${fmt(rent)}.`);
      } else {
        rent = rentFor(g, i, opts);
        log(g, `${p.name} dừng ở ${sq.name}, trả ${fmt(rent)} tiền thuê cho ${pname(g, st.owner)}.`);
      }
      pay(g, p, rent, st.owner);
      return;
    }
    case "tax":
      log(g, `${p.name} nộp ${sq.name} ${fmt(sq.amount)}.`);
      pay(g, p, sq.amount, null);
      return;
    case "chance": case "chest":
      drawCard(g, p, sq.type, opts, rnd);
      return;
    case "gotojail":
      log(g, `${p.name} dừng ở ô VÀO TÙ.`);
      sendToJail(g, p);
      return;
    case "go":
      log(g, `${p.name} dừng đúng ô BẮT ĐẦU.`);
      return;
    case "jail":
      log(g, `${p.name} ghé Thăm Tù.`);
      return;
    case "parking":
      log(g, `${p.name} nghỉ ở Bãi Đỗ Xe Miễn Phí.`);
      return;
  }
}

function sendToJail(g, p) {
  p.pos = JAIL_POS;
  p.inJail = true;
  p.jailTurns = 0;
  log(g, `${p.name} vào tù.`);
  if (isCurrent(g, p)) {
    g.turn.canRollAgain = false;
    g.turn.doubles = 0;
    g.turn.after = [];
    if (g.turn.pending && g.turn.pending.kind !== "buy") g.turn.pending = null;
  }
}

function drawCard(g, p, deck, opts, rnd) {
  const d = g.decks[deck];
  const idx = d.shift();
  const cards = deck === "chance" ? CHANCE_CARDS : CHEST_CARDS;
  const card = cards[idx];
  const deckName = deck === "chance" ? "Cơ Hội" : "Khí Vận";
  if (card.a.t !== "jailCard") d.push(idx);
  g.lastCard = { seq: g.seq + 1, pid: p.id, deck, text: card.text };
  log(g, `${p.name} rút thẻ ${deckName}: “${card.text}”`);
  const a = card.a;
  switch (a.t) {
    case "jailCard":
      p.jailCards.push(deck);
      return;
    case "money":
      if (a.v > 0) receive(g, p, a.v); else pay(g, p, -a.v, null);
      return;
    case "collectEach":
      for (const q of active(g)) if (q.id !== p.id) pay(g, q, a.v, p.id);
      return;
    case "payEach":
      for (const q of active(g)) if (q.id !== p.id) pay(g, p, a.v, q.id);
      return;
    case "advance":
      moveForwardTo(g, p, a.to);
      land(g, p, { now: opts.now }, rnd);
      return;
    case "back3":
      p.pos = (p.pos + 37) % 40;
      land(g, p, { now: opts.now }, rnd);
      return;
    case "nearestUtil": {
      const dest = nextOf(p.pos, UTILS);
      moveForwardTo(g, p, dest);
      land(g, p, { now: opts.now, utilTen: true }, rnd);
      return;
    }
    case "nearestStation": {
      const dest = nextOf(p.pos, STATIONS);
      moveForwardTo(g, p, dest);
      land(g, p, { now: opts.now, doubleStation: true }, rnd);
      return;
    }
    case "repairs": {
      let houses = 0, hotels = 0;
      for (const i of BUYABLE) {
        const st = g.props[i];
        if (st.owner !== p.id) continue;
        if (st.houses === 5) hotels++; else houses += st.houses;
      }
      const cost = houses * a.house + hotels * a.hotel;
      if (cost > 0) {
        log(g, `${p.name} có ${houses} nhà, ${hotels} khách sạn, trả ${fmt(cost)}.`);
        pay(g, p, cost, null);
      } else log(g, `${p.name} không có nhà nào, không phải trả.`);
      return;
    }
    case "jail":
      sendToJail(g, p);
      return;
  }
}

function nextOf(pos, list) {
  for (let k = 1; k <= 40; k++) {
    const j = (pos + k) % 40;
    if (list.includes(j)) return j;
  }
  return list[0];
}

// Sau khi một bước xử lý xong, chạy tiếp các việc còn chờ trong lượt.
function settle(g, rnd, now) {
  const t = g.turn;
  if (g.phase !== "playing" || !t) return;
  if (g.auction || t.pending) return;
  const p = player(g, t.pid);
  while (t.after.length && !g.auction && !t.pending) {
    const step = t.after.shift();
    if (step === "mr" && !p.inJail && !p.bankrupt) mrMonopoly(g, p, rnd, now);
  }
  if (!g.auction && !t.pending && t.stage === "moving") t.stage = "done";
}

function mrMonopoly(g, p, rnd, now) {
  let target = null;
  for (let k = 1; k < 40; k++) {
    const j = (p.pos + k) % 40;
    if (BOARD[j].price && !g.props[j].owner) { target = j; break; }
  }
  let why = "ô đất trống gần nhất";
  if (target === null) {
    why = "ô đất của đối thủ gần nhất";
    for (let k = 1; k < 40; k++) {
      const j = (p.pos + k) % 40;
      const st = g.props[j];
      if (BOARD[j].price && st.owner && st.owner !== p.id && !st.mortgaged) { target = j; break; }
    }
  }
  if (target === null) { log(g, "Ngài Monopoly: không còn ô nào phù hợp để tới."); return; }
  log(g, `Ngài Monopoly đưa ${p.name} tới ${why}: ${BOARD[target].name}.`);
  moveForwardTo(g, p, target);
  land(g, p, { now }, rnd);
}

// ---------- Đấu giá ----------

function startAuction(g, i, now) {
  g.auction = { sq: i, high: 0, bidder: null, endsAt: now + AUCTION_FIRST_MS, out: [], id: g.seq + 1 };
  log(g, `Bắt đầu đấu giá ${BOARD[i].name}. Giá khởi điểm ${fmt(AUCTION_START)}, bước giá ${fmt(AUCTION_STEP)}.`);
}

function nextQueuedAuction(g, now) {
  while (g.auctionQueue.length) {
    const i = g.auctionQueue.shift();
    if (!g.props[i].owner) { startAuction(g, i, now); return true; }
  }
  return false;
}

function finalizeAuction(g, rnd, now) {
  const a = g.auction;
  g.auction = null;
  const sq = BOARD[a.sq];
  const b = a.bidder && player(g, a.bidder);
  if (b && !b.bankrupt && b.money >= a.high) {
    pay(g, b, a.high, null);
    g.props[a.sq].owner = b.id;
    log(g, `${b.name} thắng đấu giá ${sq.name} với giá ${fmt(a.high)}.`);
  } else if (b) {
    log(g, `${b.name} không còn đủ tiền trả ${fmt(a.high)}. ${sq.name} vẫn thuộc Ngân hàng.`);
  } else {
    log(g, `Không ai trả giá. ${sq.name} vẫn thuộc Ngân hàng.`);
  }
  if (!nextQueuedAuction(g, now)) settle(g, rnd, now);
}

function maybeEndAuctionEarly(g, rnd, now) {
  const a = g.auction;
  if (!a) return;
  const still = active(g).filter((p) => !a.out.includes(p.id));
  if (!a.bidder && still.length === 0) finalizeAuction(g, rnd, now);
  else if (a.bidder && still.every((p) => p.id === a.bidder)) finalizeAuction(g, rnd, now);
}

// Gọi định kỳ (báo thức của máy chủ). Trả về true nếu có thay đổi.
export function tick(g, rnd, now) {
  if (g.phase === "playing" && g.auction && now >= g.auction.endsAt) {
    finalizeAuction(g, rnd, now);
    after(g);
    return true;
  }
  return false;
}

// ---------- Phá sản & kết thúc ----------

function goBankrupt(g, p, credId, rnd, now) {
  // 1. Bán toàn bộ nhà/khách sạn cho Ngân hàng với giá 50%.
  for (const i of BUYABLE) {
    const st = g.props[i];
    if (st.owner !== p.id || !st.houses) continue;
    const half = GROUPS[BOARD[i].group].house / 2;
    receive(g, p, half * st.houses);
    if (st.houses === 5) g.hotels++; else g.houses += st.houses;
    st.houses = 0;
  }
  const cred = credId ? player(g, credId) : null;
  const myProps = BUYABLE.filter((i) => g.props[i].owner === p.id);
  if (cred && !cred.bankrupt) {
    cred.money += p.money; // tiền còn lại (hoặc phần nợ chưa trả được bị trừ lại)
    if (cred.money < 0 && !cred.debtTo) cred.debtTo = "bank";
    for (const i of myProps) {
      g.props[i].owner = cred.id;
      if (g.props[i].mortgaged) g.decisions.push({ pid: cred.id, sq: i });
    }
    cred.jailCards.push(...p.jailCards);
    log(g, `${p.name} PHÁ SẢN. Toàn bộ tài sản chuyển cho ${cred.name}.`);
  } else {
    for (const i of myProps) {
      Object.assign(g.props[i], { owner: null, houses: 0, mortgaged: false });
      g.auctionQueue.push(i);
    }
    for (const d of p.jailCards) g.decks[d].push(0);
    log(g, `${p.name} PHÁ SẢN. Toàn bộ đất trả về Ngân hàng.`);
  }
  p.money = 0; p.jailCards = []; p.bankrupt = true; p.debtTo = null; p.inJail = false;
  g.trades = g.trades.filter((t) => t.from !== p.id && t.to !== p.id);
  g.decisions = g.decisions.filter((d) => d.pid !== p.id);
  if (g.auction) {
    g.auction.out = g.auction.out.filter((id) => id !== p.id);
    if (g.auction.bidder === p.id) { g.auction.bidder = null; g.auction.high = 0; }
  }

  if (g.settings.winMode !== "last") { endGame(g, "bankrupt"); return; }
  if (active(g).length <= 1) { endGame(g, "last"); return; }

  if (isCurrent(g, p)) {
    g.auction = null; // phiên đấu giá dở dang của lượt này (nếu có) bị hủy, đất quay lại hàng chờ
    advanceTurn(g);
  }
  if (!g.auction) nextQueuedAuction(g, now);
  maybeEndAuctionEarly(g, rnd, now);
}

function endGame(g, reason) {
  const mode = g.settings.winMode;
  const rows = g.players.map((p) => ({ id: p.id, name: p.name, cash: p.money, worth: netWorth(g, p), bankrupt: p.bankrupt }));
  const key = mode === "cash" ? "cash" : "worth";
  rows.sort((a, b) => (a.bankrupt - b.bankrupt) || (b[key] - a[key]));
  g.result = { reason, mode, ranking: rows };
  g.phase = "ended";
  g.auction = null;
  g.auctionQueue = [];
  g.trades = [];
  g.turn = null;
  log(g, `Ván đấu kết thúc. ${rows[0].name} thắng!`);
}

function advanceTurn(g) {
  const idx = g.order.indexOf(g.turn.pid);
  for (let k = 1; k <= g.order.length; k++) {
    const id = g.order[(idx + k) % g.order.length];
    if (!player(g, id).bankrupt) {
      g.turn = newTurn(g, id);
      log(g, `Lượt của ${pname(g, id)}.`);
      return;
    }
  }
}

// ---------- Giao dịch ----------

function normalizeSide(raw) {
  const s = raw || {};
  const money = Number(s.money || 0);
  if (!Number.isInteger(money) || money < 0) fail("Số tiền không hợp lệ.");
  if (money % 10 !== 0) fail("Số tiền phải là bội số của 10k.");
  const props = [...new Set((s.props || []).map(Number))];
  const cards = (s.cards || []).map(String);
  for (const i of props) if (!BUYABLE.includes(i)) fail("Ô đất không hợp lệ.");
  for (const c of cards) if (c !== "chance" && c !== "chest") fail("Thẻ không hợp lệ.");
  return { money, props, cards };
}

function hasCards(p, cards) {
  const pool = [...p.jailCards];
  for (const c of cards) {
    const k = pool.indexOf(c);
    if (k < 0) return false;
    pool.splice(k, 1);
  }
  return true;
}

function checkSide(g, p, side) {
  for (const i of side.props) {
    if (g.props[i].owner !== p.id) fail(`${p.name} không còn sở hữu ${BOARD[i].name}.`);
    if (groupHasBuildings(g, BOARD[i].group)) fail(`Phải bán hết nhà trong bộ màu của ${BOARD[i].name} trước khi giao dịch.`);
  }
  if (!hasCards(p, side.cards)) fail(`${p.name} không có đủ thẻ Ra tù.`);
  if (side.money > p.money) fail(`${p.name} không đủ ${fmt(side.money)}.`);
}

function validateTrade(g, t) {
  const a = player(g, t.from), b = player(g, t.to);
  if (!a || !b || a.bankrupt || b.bankrupt) fail("Người chơi không còn trong ván.");
  checkSide(g, a, t.give);
  checkSide(g, b, t.want);
}

function proposeTrade(g, p, act) {
  const to = player(g, act.to);
  if (!to || to.id === p.id || to.bankrupt) fail("Chọn người giao dịch hợp lệ.");
  const give = normalizeSide(act.give), want = normalizeSide(act.want);
  if (!give.props.length && !want.props.length && !give.cards.length && !want.cards.length) fail("Giao dịch phải có ít nhất 1 ô đất hoặc 1 thẻ Ra tù.");
  if (g.trades.filter((t) => t.from === p.id).length >= 3) fail("Bạn đang có 3 đề nghị chờ trả lời. Hãy hủy bớt.");
  const t = { id: g.nextId++, from: p.id, to: to.id, give, want };
  validateTrade(g, t);
  g.trades.push(t);
  log(g, `${p.name} gửi đề nghị giao dịch tới ${to.name}.`);
  return t;
}

function describeSide(side) {
  const parts = [];
  if (side.money) parts.push(fmt(side.money));
  for (const i of side.props) parts.push(BOARD[i].name);
  for (const c of side.cards) parts.push("thẻ Ra tù");
  return parts.join(", ") || "không có gì";
}

function acceptTrade(g, p, id) {
  const t = g.trades.find((x) => x.id === id);
  if (!t || t.to !== p.id) fail("Không tìm thấy đề nghị này.");
  validateTrade(g, t);
  const a = player(g, t.from), b = p;
  const move = (from, to, side) => {
    if (side.money) { from.money -= side.money; to.money += side.money; }
    for (const i of side.props) {
      g.props[i].owner = to.id;
      if (g.props[i].mortgaged) g.decisions.push({ pid: to.id, sq: i });
    }
    for (const c of side.cards) {
      from.jailCards.splice(from.jailCards.indexOf(c), 1);
      to.jailCards.push(c);
    }
  };
  move(a, b, t.give);
  move(b, a, t.want);
  g.trades = g.trades.filter((x) => x.id !== id);
  log(g, `Giao dịch thành công: ${a.name} đưa ${describeSide(t.give)}; ${b.name} đưa ${describeSide(t.want)}.`);
}

function pruneTrades(g) {
  g.trades = g.trades.filter((t) => {
    try { validateTrade(g, t); return true; } catch { return false; }
  });
}

// ---------- Hành động chính ----------

function requireTurn(g, p) {
  if (!isCurrent(g, p)) fail("Chưa tới lượt của bạn.");
}
function requireNoBlock(g, p) {
  if (g.auction) fail("Đang đấu giá, chờ phiên đấu giá kết thúc.");
  if (g.decisions.some((d) => d.pid === p.id)) fail("Bạn cần quyết định với đất thế chấp vừa nhận trước.");
}

function ownProp(g, p, i) {
  i = Number(i);
  if (!BUYABLE.includes(i)) fail("Ô không hợp lệ.");
  if (g.props[i].owner !== p.id) fail("Bạn không sở hữu ô này.");
  return i;
}

export function applyAction(g, pid, act, rnd, now) {
  if (!act || typeof act.type !== "string") fail("Thao tác không hợp lệ.");
  const p = pid ? player(g, pid) : null;
  if (!p) fail("Bạn đang ở chế độ xem.");

  // --- Phòng chờ ---
  if (g.phase === "lobby") {
    switch (act.type) {
      case "setName": {
        const n = cleanName(act.name);
        if (!n) fail("Tên không được để trống.");
        p.name = n; return;
      }
      case "setColor": {
        const c = Number(act.color);
        if (!(c >= 0 && c < COLORS.length)) fail("Màu không hợp lệ.");
        if (g.players.some((q) => q.color === c && q.id !== p.id)) fail("Màu này đã có người chọn.");
        p.color = c; return;
      }
      case "settings":
        if (g.hostId !== p.id) fail("Chỉ chủ phòng được đổi cài đặt.");
        if (typeof act.speedDie === "boolean") g.settings.speedDie = act.speedDie;
        if (["networth", "cash", "last"].includes(act.winMode)) g.settings.winMode = act.winMode;
        return;
      case "kick": {
        if (g.hostId !== p.id) fail("Chỉ chủ phòng được mời người khác ra.");
        if (act.target === p.id) fail("Không thể tự mời mình ra.");
        const q = player(g, act.target);
        if (!q) fail("Không tìm thấy người chơi.");
        log(g, `${q.name} đã bị mời ra khỏi phòng.`);
        removeFromLobby(g, q.id); return;
      }
      case "leave":
        log(g, `${p.name} đã rời phòng.`);
        removeFromLobby(g, p.id); return;
      case "start":
        if (g.hostId !== p.id) fail("Chỉ chủ phòng được bắt đầu.");
        startGame(g, rnd); return;
    }
    fail("Ván chưa bắt đầu.");
  }

  if (g.phase === "ended") {
    if (act.type === "restart") {
      if (g.hostId !== p.id) fail("Chỉ chủ phòng được mở ván mới.");
      g.phase = "lobby"; g.turn = null; g.result = null; g.order = [];
      for (const q of g.players) q.bankrupt = false;
      log(g, "Chủ phòng mở ván mới. Mọi người quay lại phòng chờ.");
      return;
    }
    fail("Ván đã kết thúc.");
  }

  // --- Đang chơi ---
  if (act.type === "endGame") {
    if (g.hostId !== p.id) fail("Chỉ chủ phòng được kết thúc ván.");
    log(g, `Chủ phòng kết thúc ván.`);
    endGame(g, "host");
    return;
  }
  if (p.bankrupt) fail("Bạn đã phá sản, chỉ có thể xem.");
  const t = g.turn;

  switch (act.type) {
    case "roll": {
      requireTurn(g, p); requireNoBlock(g, p);
      if (t.pending) fail("Hãy xử lý ô vừa dừng trước.");
      if (p.money < 0) fail("Bạn đang nợ. Hãy bán nhà / thế chấp để trả nợ, hoặc tuyên bố phá sản.");
      if (!(t.stage === "start" || (t.stage === "done" && t.canRollAgain))) fail("Bạn không thể tung xúc xắc lúc này.");
      doRoll(g, p, rnd, now);
      break;
    }
    case "payJail": {
      requireTurn(g, p); requireNoBlock(g, p);
      if (!p.inJail || t.stage !== "start") fail("Chỉ nộp phạt ở đầu lượt khi đang ở tù.");
      if (p.money < JAIL_FINE) fail(`Bạn cần ${fmt(JAIL_FINE)} để nộp phạt.`);
      pay(g, p, JAIL_FINE, null);
      p.inJail = false; p.jailTurns = 0;
      log(g, `${p.name} nộp phạt ${fmt(JAIL_FINE)} để ra tù.`);
      break;
    }
    case "useJailCard": {
      requireTurn(g, p); requireNoBlock(g, p);
      if (!p.inJail || t.stage !== "start") fail("Chỉ dùng thẻ ở đầu lượt khi đang ở tù.");
      if (!p.jailCards.length) fail("Bạn không có thẻ Ra tù.");
      const d = p.jailCards.pop();
      g.decks[d].push(0);
      p.inJail = false; p.jailTurns = 0;
      log(g, `${p.name} dùng thẻ Ra tù miễn phí.`);
      break;
    }
    case "buy": {
      requireTurn(g, p);
      if (!t.pending || t.pending.kind !== "buy") fail("Không có ô nào để mua.");
      const i = t.pending.sq;
      if (p.money < BOARD[i].price) fail("Bạn không đủ tiền.");
      pay(g, p, BOARD[i].price, null);
      g.props[i].owner = p.id;
      t.pending = null;
      log(g, `${p.name} mua ${BOARD[i].name} với giá ${fmt(BOARD[i].price)}.`);
      settle(g, rnd, now);
      break;
    }
    case "decline": {
      requireTurn(g, p);
      if (!t.pending || t.pending.kind !== "buy") fail("Không có ô nào để từ chối.");
      const i = t.pending.sq;
      t.pending = null;
      log(g, `${p.name} không mua ${BOARD[i].name}.`);
      startAuction(g, i, now);
      break;
    }
    case "bus": {
      requireTurn(g, p);
      if (!t.pending || t.pending.kind !== "bus") fail("Không có lựa chọn Xe buýt.");
      const { a, b } = t.pending;
      const steps = act.choice === "a" ? a : act.choice === "b" ? b : act.choice === "sum" ? a + b : null;
      if (!steps) fail("Lựa chọn không hợp lệ.");
      t.pending = null;
      log(g, `${p.name} chọn đi ${steps} bước (Xe buýt).`);
      moveBy(g, p, steps);
      land(g, p, { now }, rnd);
      settle(g, rnd, now);
      break;
    }
    case "teleport": {
      requireTurn(g, p);
      if (!t.pending || t.pending.kind !== "teleport") fail("Không có lựa chọn di chuyển tự do.");
      const dest = Number(act.sq);
      if (!(Number.isInteger(dest) && dest >= 0 && dest < 40)) fail("Ô không hợp lệ.");
      t.pending = null;
      log(g, `${p.name} chọn đi tới ${BOARD[dest].name}.`);
      if (dest !== p.pos) moveForwardTo(g, p, dest);
      land(g, p, { now }, rnd);
      settle(g, rnd, now);
      break;
    }
    case "endTurn": {
      requireTurn(g, p); requireNoBlock(g, p);
      if (t.pending) fail("Hãy xử lý ô vừa dừng trước.");
      if (t.stage !== "done") fail("Bạn chưa tung xúc xắc.");
      if (t.canRollAgain) fail("Bạn tung được đôi, hãy tung tiếp.");
      if (p.money < 0) fail("Bạn đang nợ. Hãy bán nhà / thế chấp để trả nợ, hoặc tuyên bố phá sản.");
      advanceTurn(g);
      break;
    }
    case "build": {
      const i = ownProp(g, p, act.sq);
      const sq = BOARD[i], st = g.props[i];
      if (sq.type !== "prop") fail("Chỉ xây nhà trên đường phố.");
      if (!ownsGroup(g, p.id, sq.group)) fail("Bạn cần sở hữu đủ bộ màu.");
      const members = GROUP_MEMBERS[sq.group];
      if (members.some((j) => g.props[j].mortgaged)) fail("Có ô trong bộ màu đang thế chấp.");
      const min = Math.min(...members.map((j) => g.props[j].houses));
      if (st.houses >= 5) fail("Ô này đã có khách sạn.");
      if (st.houses !== min) fail("Phải xây đều: các ô khác cùng màu cần có thêm nhà trước.");
      const cost = GROUPS[sq.group].house;
      if (p.money < cost) fail(`Bạn cần ${fmt(cost)}.`);
      if (st.houses === 4) {
        if (g.hotels <= 0) fail("Ngân hàng đã hết khách sạn.");
        g.hotels--; g.houses += 4; st.houses = 5;
        log(g, `${p.name} xây khách sạn ở ${sq.name} (${fmt(cost)}).`);
      } else {
        if (g.houses <= 0) fail("Ngân hàng đã hết nhà.");
        g.houses--; st.houses++;
        log(g, `${p.name} xây nhà thứ ${st.houses} ở ${sq.name} (${fmt(cost)}).`);
      }
      p.money -= cost;
      break;
    }
    case "sell": {
      const i = ownProp(g, p, act.sq);
      const sq = BOARD[i], st = g.props[i];
      if (!st.houses) fail("Ô này không có nhà.");
      const max = Math.max(...GROUP_MEMBERS[sq.group].map((j) => g.props[j].houses));
      if (st.houses !== max) fail("Phải bán đều: bán ở ô có nhiều nhà nhất trước.");
      const half = GROUPS[sq.group].house / 2;
      if (st.houses === 5) {
        if (g.houses >= 4) {
          g.houses -= 4; g.hotels++; st.houses = 4; receive(g, p, half);
          log(g, `${p.name} bán khách sạn ở ${sq.name}, đổi lại 4 nhà, nhận ${fmt(half)}.`);
        } else {
          const keep = g.houses;
          g.houses = 0; g.hotels++; st.houses = keep; receive(g, p, half * (5 - keep));
          log(g, `${p.name} bán khách sạn ở ${sq.name}. Ngân hàng chỉ còn ${keep} nhà để đổi, nhận ${fmt(half * (5 - keep))}.`);
        }
      } else {
        st.houses--; g.houses++; receive(g, p, half);
        log(g, `${p.name} bán 1 nhà ở ${sq.name}, nhận ${fmt(half)}.`);
      }
      break;
    }
    case "mortgage": {
      const i = ownProp(g, p, act.sq);
      const st = g.props[i];
      if (st.mortgaged) fail("Ô này đã thế chấp.");
      if (BOARD[i].type === "prop" && groupHasBuildings(g, BOARD[i].group)) fail("Phải bán hết nhà trong bộ màu trước khi thế chấp.");
      st.mortgaged = true;
      receive(g, p, mortgageValue(i));
      log(g, `${p.name} thế chấp ${BOARD[i].name}, nhận ${fmt(mortgageValue(i))}.`);
      break;
    }
    case "unmortgage": {
      const i = ownProp(g, p, act.sq);
      const st = g.props[i];
      if (!st.mortgaged) fail("Ô này không thế chấp.");
      const cost = unmortgageCost(i);
      if (p.money < cost) fail(`Bạn cần ${fmt(cost)} để giải chấp.`);
      pay(g, p, cost, null);
      st.mortgaged = false;
      log(g, `${p.name} giải chấp ${BOARD[i].name}, trả ${fmt(cost)}.`);
      break;
    }
    case "decide": {
      const i = Number(act.sq);
      const k = g.decisions.findIndex((d) => d.pid === p.id && d.sq === i);
      if (k < 0) fail("Không có quyết định nào cho ô này.");
      if (act.choice === "unmortgage") {
        const cost = unmortgageCost(i);
        if (p.money < cost) fail(`Bạn cần ${fmt(cost)} để giải chấp. Hãy chọn Giữ thế chấp.`);
        pay(g, p, cost, null);
        g.props[i].mortgaged = false;
        log(g, `${p.name} giải chấp ngay ${BOARD[i].name}, trả ${fmt(cost)}.`);
      } else if (act.choice === "keep") {
        const fee = transferFee(i);
        pay(g, p, fee, null);
        log(g, `${p.name} giữ thế chấp ${BOARD[i].name}, trả phí chuyển nhượng ${fmt(fee)}.`);
      } else fail("Lựa chọn không hợp lệ.");
      g.decisions.splice(k, 1);
      break;
    }
    case "bid": {
      const a = g.auction;
      if (!a) fail("Không có phiên đấu giá nào.");
      if (a.out.includes(p.id)) fail("Bạn đã rời phiên đấu giá này.");
      const amount = Number(act.amount);
      const min = a.high ? a.high + AUCTION_STEP : AUCTION_START;
      if (!Number.isInteger(amount) || amount % 10 !== 0) fail("Giá phải là bội số của 10k.");
      if (amount < min) fail(`Giá tối thiểu lúc này là ${fmt(min)}.`);
      if (amount > p.money) fail("Bạn không đủ tiền.");
      a.high = amount; a.bidder = p.id;
      a.endsAt = Math.max(a.endsAt, now + AUCTION_BID_MS);
      log(g, `${p.name} trả ${fmt(amount)} cho ${BOARD[a.sq].name}.`);
      maybeEndAuctionEarly(g, rnd, now);
      break;
    }
    case "withdraw": {
      const a = g.auction;
      if (!a) fail("Không có phiên đấu giá nào.");
      if (a.bidder === p.id) fail("Bạn đang trả giá cao nhất.");
      if (!a.out.includes(p.id)) a.out.push(p.id);
      log(g, `${p.name} rời phiên đấu giá.`);
      maybeEndAuctionEarly(g, rnd, now);
      break;
    }
    case "proposeTrade":
      proposeTrade(g, p, act);
      break;
    case "counterTrade": {
      const old = g.trades.find((x) => x.id === Number(act.id));
      if (!old || old.to !== p.id) fail("Không tìm thấy đề nghị này.");
      g.trades = g.trades.filter((x) => x !== old);
      proposeTrade(g, p, { to: old.from, give: act.give, want: act.want });
      break;
    }
    case "acceptTrade":
      acceptTrade(g, p, Number(act.id));
      break;
    case "rejectTrade": {
      const tr = g.trades.find((x) => x.id === Number(act.id));
      if (!tr || tr.to !== p.id) fail("Không tìm thấy đề nghị này.");
      g.trades = g.trades.filter((x) => x !== tr);
      log(g, `${p.name} từ chối đề nghị giao dịch của ${pname(g, tr.from)}.`);
      break;
    }
    case "cancelTrade": {
      const tr = g.trades.find((x) => x.id === Number(act.id));
      if (!tr || tr.from !== p.id) fail("Không tìm thấy đề nghị này.");
      g.trades = g.trades.filter((x) => x !== tr);
      log(g, `${p.name} hủy đề nghị giao dịch.`);
      break;
    }
    case "bankrupt": {
      if (p.money >= 0) fail("Bạn không nợ ai.");
      const cred = p.debtTo && p.debtTo !== "bank" ? p.debtTo : null;
      goBankrupt(g, p, cred, rnd, now);
      break;
    }
    case "resign": {
      const cred = p.money < 0 && p.debtTo && p.debtTo !== "bank" ? p.debtTo : null;
      log(g, `${p.name} xin rời ván.`);
      goBankrupt(g, p, cred, rnd, now);
      break;
    }
    default:
      fail("Thao tác không hợp lệ.");
  }
  after(g);
}

function after(g) {
  if (g.phase !== "playing") return;
  normalizeDebts(g);
  pruneTrades(g);
}

function doRoll(g, p, rnd, now) {
  const t = g.turn;
  const a = d6(rnd), b = d6(rnd);
  const seq = g.seq + 1;
  if (p.inJail) {
    g.lastRoll = { seq, pid: p.id, dice: [a, b], speed: null };
    t.canRollAgain = false;
    if (a === b) {
      p.inJail = false; p.jailTurns = 0;
      log(g, `${p.name} tung ${a}+${b}, ra đôi và được ra tù.`);
      t.stage = "moving";
      moveBy(g, p, a + b);
      land(g, p, { now }, rnd);
      settle(g, rnd, now);
      return;
    }
    p.jailTurns++;
    if (p.jailTurns >= 3) {
      log(g, `${p.name} tung ${a}+${b}, lần thứ 3 không ra đôi, bắt buộc nộp ${fmt(JAIL_FINE)} và đi tiếp.`);
      pay(g, p, JAIL_FINE, null);
      p.inJail = false; p.jailTurns = 0;
      t.stage = "moving";
      moveBy(g, p, a + b);
      land(g, p, { now }, rnd);
      settle(g, rnd, now);
      return;
    }
    log(g, `${p.name} tung ${a}+${b}, không ra đôi, ở lại tù (lần ${p.jailTurns}/3).`);
    t.stage = "done";
    return;
  }

  const s = t.speed ? SPEED_FACES[Math.floor(rnd() * 6)] : null;
  g.lastRoll = { seq, pid: p.id, dice: [a, b], speed: s };
  const dbl = a === b;
  const speedText = s === null ? "" : s === "bus" ? " + Xe buýt" : s === "mr" ? " + Ngài Monopoly" : ` + ${s}`;
  log(g, `${p.name} tung ${a}+${b}${speedText}${dbl ? " (đôi)" : ""}.`);
  t.canRollAgain = false;
  t.stage = "moving";

  if (dbl) {
    t.doubles++;
    if (t.doubles >= 3) {
      log(g, `${p.name} tung đôi 3 lần liên tiếp!`);
      sendToJail(g, p);
      t.stage = "done";
      return;
    }
  }
  if (typeof s === "number" && dbl && s === a) {
    log(g, `Ba viên giống nhau! ${p.name} được chọn đi tới bất kỳ ô nào.`);
    t.pending = { kind: "teleport" };
    return;
  }
  t.canRollAgain = dbl;
  if (s === "bus") {
    t.pending = { kind: "bus", a, b };
    return;
  }
  if (s === "mr") t.after.push("mr");
  moveBy(g, p, a + b + (typeof s === "number" ? s : 0));
  land(g, p, { now }, rnd);
  settle(g, rnd, now);
}

// Kiểm tra bất biến (dùng khi kiểm thử).
export function checkInvariants(g) {
  if (g.phase !== "playing") return;
  let houses = 0, hotels = 0;
  for (const i of BUYABLE) {
    const st = g.props[i];
    if (st.houses < 0 || st.houses > 5) throw new Error("houses out of range at " + i);
    if (st.houses === 5) hotels++; else houses += st.houses;
    if (st.houses && (st.mortgaged || !st.owner)) throw new Error("building on mortgaged/unowned " + i);
    if (st.owner && !player(g, st.owner)) throw new Error("bad owner");
    if (st.owner && player(g, st.owner).bankrupt) throw new Error("bankrupt owner " + i);
  }
  if (houses + g.houses !== HOUSE_STOCK) throw new Error(`house stock mismatch ${houses}+${g.houses}`);
  if (hotels + g.hotels !== HOTEL_STOCK) throw new Error("hotel stock mismatch");
  const cards = { chance: 0, chest: 0 };
  for (const p of g.players) for (const c of p.jailCards) cards[c]++;
  if (g.decks.chance.length + cards.chance !== 16) throw new Error("chance deck size " + g.decks.chance.length + "+" + cards.chance);
  if (g.decks.chest.length + cards.chest !== 16) throw new Error("chest deck size");
  if (!g.turn || player(g, g.turn.pid).bankrupt) throw new Error("bad turn");
}
