// Dữ liệu bàn cờ, thẻ bài và hằng số của game Cờ Tỷ Phú.
// Mọi số tiền tính theo đơn vị NGHÌN (k): 15000 = 15M, 600 = 600k.

export const START_MONEY = 15000;      // 15M
export const SPEED_BONUS = 1000;       // +1M khi chơi Xúc xắc tốc độ
export const GO_SALARY = 2000;         // 2M
export const JAIL_FINE = 500;          // 500k
export const AUCTION_START = 100;      // giá khởi điểm đấu giá 100k
export const AUCTION_STEP = 10;        // bước giá tối thiểu 10k
export const HOUSE_STOCK = 32;
export const HOTEL_STOCK = 12;
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
export const JAIL_POS = 10;

export const GROUPS = {
  brown:     { name: "Nâu",        color: "#8B5A2B", house: 500 },
  lightblue: { name: "Xanh nhạt",  color: "#38BDF8", house: 500 },
  pink:      { name: "Hồng",       color: "#C026D3", house: 1000 },
  orange:    { name: "Cam",        color: "#F97316", house: 1000 },
  red:       { name: "Đỏ",         color: "#DC2626", house: 1500 },
  yellow:    { name: "Vàng",       color: "#FACC15", house: 1500 },
  green:     { name: "Xanh lá",    color: "#16A34A", house: 2000 },
  darkblue:  { name: "Xanh đậm",   color: "#1E3A8A", house: 2000 },
  station:   { name: "Sân bay",    color: "#1F2937", house: 0 },
  util:      { name: "Công ty",    color: "#A8B0BC", house: 0 },
};

// Tiền thuê: [đất trống, 1 nhà, 2 nhà, 3 nhà, 4 nhà, khách sạn]
const P = (name, short, group, price, rent) => ({ type: "prop", name, short, group, price, rent });
const S = (name, short) => ({ type: "station", name, short, group: "station", price: 2000 });
const U = (name, short) => ({ type: "util", name, short, group: "util", price: 1500 });

export const BOARD = [
  { type: "go", name: "BẮT ĐẦU", short: "Bắt đầu" },
  P("Kim tự tháp Giza", "Giza", "brown", 600, [20, 100, 300, 900, 1600, 2500]),
  { type: "chest", name: "Khí Vận", short: "Khí Vận" },
  P("Đền Angkor Wat", "Angkor Wat", "brown", 600, [40, 200, 600, 1800, 3200, 4500]),
  { type: "tax", name: "Thuế Thu Nhập", short: "Thuế TN", amount: 2000 },
  S("Sân bay Heathrow", "Heathrow"),
  P("Vạn Lý Trường Thành", "Vạn Lý", "lightblue", 1000, [60, 300, 900, 2700, 4000, 5500]),
  { type: "chance", name: "Cơ Hội", short: "Cơ Hội" },
  P("Đền Taj Mahal", "Taj Mahal", "lightblue", 1000, [60, 300, 900, 2700, 4000, 5500]),
  P("Thành cổ Petra", "Petra", "lightblue", 1200, [80, 400, 1000, 3000, 4500, 6000]),
  { type: "jail", name: "Thăm Tù", short: "Nhà tù" },
  P("Machu Picchu", "Machu Picchu", "pink", 1400, [100, 500, 1500, 4500, 6250, 7500]),
  U("Công ty Điện lực", "Điện lực"),
  P("Chichén Itzá", "Chichén Itzá", "pink", 1400, [100, 500, 1500, 4500, 6250, 7500]),
  P("Tượng Chúa Cứu Thế Rio", "Rio", "pink", 1600, [120, 600, 1800, 5000, 7000, 9000]),
  S("Sân bay JFK", "JFK"),
  P("Đấu trường La Mã", "Đấu trường", "orange", 1800, [140, 700, 2000, 5500, 7500, 9500]),
  { type: "chest", name: "Khí Vận", short: "Khí Vận" },
  P("Tháp nghiêng Pisa", "Pisa", "orange", 1800, [140, 700, 2000, 5500, 7500, 9500]),
  P("Đền Parthenon Athens", "Parthenon", "orange", 2000, [160, 800, 2200, 6000, 8000, 10000]),
  { type: "parking", name: "Bãi Đỗ Xe Miễn Phí", short: "Đỗ xe" },
  P("Nhà hát Opera Sydney", "Sydney", "red", 2200, [180, 900, 2500, 7000, 8750, 10500]),
  { type: "chance", name: "Cơ Hội", short: "Cơ Hội" },
  P("Marina Bay Sands", "Marina Bay", "red", 2200, [180, 900, 2500, 7000, 8750, 10500]),
  P("Tháp Burj Khalifa", "Burj Khalifa", "red", 2400, [200, 1000, 3000, 7500, 9250, 11000]),
  S("Sân bay Changi", "Changi"),
  P("Nhà thờ Sagrada Família", "Sagrada", "yellow", 2600, [220, 1100, 3300, 8000, 9750, 11500]),
  P("Tháp đồng hồ Big Ben", "Big Ben", "yellow", 2600, [220, 1100, 3300, 8000, 9750, 11500]),
  U("Công ty Cấp nước", "Cấp nước"),
  P("Khải Hoàn Môn Paris", "Khải Hoàn Môn", "yellow", 2800, [240, 1200, 3600, 8500, 10250, 12000]),
  { type: "gotojail", name: "VÀO TÙ", short: "Vào tù" },
  P("Tượng Nữ thần Tự do", "Nữ thần TD", "green", 3000, [260, 1300, 3900, 9000, 11000, 12750]),
  P("Cầu Cổng Vàng", "Cổng Vàng", "green", 3000, [260, 1300, 3900, 9000, 11000, 12750]),
  { type: "chest", name: "Khí Vận", short: "Khí Vận" },
  P("Quảng trường Thời Đại", "Times Square", "green", 3200, [280, 1500, 4500, 10000, 12000, 14000]),
  S("Sân bay Haneda", "Haneda"),
  { type: "chance", name: "Cơ Hội", short: "Cơ Hội" },
  P("Núi Phú Sĩ", "Phú Sĩ", "darkblue", 3500, [350, 1750, 5000, 11000, 13000, 15000]),
  { type: "tax", name: "Thuế Đặc Biệt", short: "Thuế ĐB", amount: 1000 },
  P("Tháp Eiffel", "Eiffel", "darkblue", 4000, [500, 2000, 6000, 14000, 17000, 20000]),
];

BOARD.forEach((sq, i) => { sq.index = i; });

export const BUYABLE = BOARD.filter(s => s.price).map(s => s.index);
export const GROUP_MEMBERS = {};
for (const i of BUYABLE) {
  const g = BOARD[i].group;
  (GROUP_MEMBERS[g] ||= []).push(i);
}
export const STATIONS = GROUP_MEMBERS.station;
export const UTILS = GROUP_MEMBERS.util;
export const STATION_RENT = [0, 250, 500, 1000, 2000];
export const UTIL_MULT = [0, 40, 100]; // nhân với tổng xúc xắc

// Thẻ bài. a = hành động.
export const CHEST_CARDS = [
  { text: "Ra tù miễn phí. Thẻ này được giữ lại tới khi cần dùng hoặc bán cho người khác.", a: { t: "jailCard" } },
  { text: "Bạn đoạt giải nhì cuộc thi sắc đẹp. Nhận 100k.", a: { t: "money", v: 100 } },
  { text: "Bán cổ phiếu có lãi. Nhận 500k.", a: { t: "money", v: 500 } },
  { text: "Bảo hiểm nhân thọ đáo hạn. Nhận 1M.", a: { t: "money", v: 1000 } },
  { text: "Được hoàn thuế thu nhập. Nhận 200k.", a: { t: "money", v: 200 } },
  { text: "Sổ tiết kiệm đáo hạn. Nhận 1M.", a: { t: "money", v: 1000 } },
  { text: "Bạn được thừa kế. Nhận 1M.", a: { t: "money", v: 1000 } },
  { text: "Nhận phí tư vấn 250k.", a: { t: "money", v: 250 } },
  { text: "Đóng viện phí 1M.", a: { t: "money", v: -1000 } },
  { text: "Ngân hàng nhầm lẫn có lợi cho bạn. Nhận 2M.", a: { t: "money", v: 2000 } },
  { text: "Đóng học phí 500k.", a: { t: "money", v: -500 } },
  { text: "Phí khám bệnh. Trả 500k.", a: { t: "money", v: -500 } },
  { text: "Hôm nay là sinh nhật bạn! Mỗi người chơi tặng bạn 100k.", a: { t: "collectEach", v: 100 } },
  { text: "Tiến thẳng tới ô BẮT ĐẦU. Nhận 2M.", a: { t: "advance", to: 0 } },
  { text: "Đóng phí sửa đường: 400k mỗi nhà, 1,15M mỗi khách sạn.", a: { t: "repairs", house: 400, hotel: 1150 } },
  { text: "Vào thẳng nhà tù. Không đi qua ô BẮT ĐẦU, không nhận 2M.", a: { t: "jail" } },
];

export const CHANCE_CARDS = [
  { text: "Ra tù miễn phí. Thẻ này được giữ lại tới khi cần dùng hoặc bán cho người khác.", a: { t: "jailCard" } },
  { text: "Bảo trì toàn bộ tài sản: trả 250k mỗi nhà, 1M mỗi khách sạn.", a: { t: "repairs", house: 250, hotel: 1000 } },
  { text: "Phạt chạy quá tốc độ 150k.", a: { t: "money", v: -150 } },
  { text: "Bạn được bầu làm Chủ tịch Hội đồng quản trị. Trả mỗi người chơi 500k.", a: { t: "payEach", v: 500 } },
  { text: "Lùi lại 3 ô.", a: { t: "back3" } },
  { text: "Tới Công ty tiện ích gần nhất. Nếu chưa có chủ, bạn được mua. Nếu đã có chủ, tung xúc xắc và trả chủ 100k nhân tổng điểm.", a: { t: "nearestUtil" } },
  { text: "Ngân hàng trả cổ tức. Nhận 500k.", a: { t: "money", v: 500 } },
  { text: "Bay tới Sân bay gần nhất. Nếu chưa có chủ, bạn được mua. Nếu đã có chủ, trả gấp đôi tiền thuê.", a: { t: "nearestStation" } },
  { text: "Nộp thuế phát sinh 150k.", a: { t: "money", v: -150 } },
  { text: "Bay tới Sân bay Heathrow. Nếu đi qua ô BẮT ĐẦU, nhận 2M.", a: { t: "advance", to: 5 } },
  { text: "Tiến thẳng tới Tháp Eiffel.", a: { t: "advance", to: 39 } },
  { text: "Tiến tới Tháp Burj Khalifa. Nếu đi qua ô BẮT ĐẦU, nhận 2M.", a: { t: "advance", to: 24 } },
  { text: "Khoản vay xây dựng của bạn đáo hạn. Nhận 1,5M.", a: { t: "money", v: 1500 } },
  { text: "Bay tới Sân bay gần nhất. Nếu chưa có chủ, bạn được mua. Nếu đã có chủ, trả gấp đôi tiền thuê.", a: { t: "nearestStation" } },
  { text: "Tiến tới Machu Picchu. Nếu đi qua ô BẮT ĐẦU, nhận 2M.", a: { t: "advance", to: 11 } },
  { text: "Vào thẳng nhà tù. Không đi qua ô BẮT ĐẦU, không nhận 2M.", a: { t: "jail" } },
];

export const COLORS = ["#2E2A33", "#FFFFFF", "#8B5CF6", "#14B8A6", "#A3ACB8", "#FF9EC7"];
export const COLOR_NAMES = ["Mã đen", "Mã trắng", "Mã tím", "Mã ngọc", "Mã bạc", "Mã hồng phấn"];

export function fmt(k) {
  // k: số nghìn. 15000 -> "15M", 1250 -> "1,25M", 600 -> "600k"
  const neg = k < 0;
  let a = Math.abs(k);
  let s;
  if (a >= 1000) {
    const m = a / 1000;
    s = (Number.isInteger(m) ? String(m) : m.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")).replace(".", ",") + "M";
  } else {
    s = a + "k";
  }
  return (neg ? "-" : "") + s;
}
