# Cờ Tỷ Phú online

Game Cờ Tỷ Phú chơi nhiều người qua mạng: tạo phòng, gửi link cho bạn bè, chơi ngay trên điện thoại hoặc máy tính. Luật theo **Monopoly Ultimate Banking** (có chế độ Xúc xắc tốc độ), bàn cờ đặt theo địa danh Việt Nam. Chạy miễn phí trên Cloudflare Workers + Durable Objects.

## Đưa game lên mạng (làm một lần, không cần biết code)

1. Đăng nhập Cloudflare: https://dash.cloudflare.com
2. Vào **Workers & Pages** → **Create** → **Import a repository**.
3. Kết nối GitHub, chọn kho chứa code này.
4. Ở ô tên dự án (Project name), nhập đúng **`co-ty-phu`**. Tên này phải khớp với dòng `name` trong file `wrangler.toml`, nếu khác thì bản dựng báo lỗi.
5. Giữ nguyên các thiết lập còn lại (lệnh deploy mặc định là `npx wrangler deploy`), bấm **Save and Deploy**.
6. Chờ 1–2 phút. Cloudflare cho bạn link dạng `https://co-ty-phu.<tên-tài-khoản>.workers.dev`. Mở link, tạo phòng, gửi link mời cho bạn bè.

Từ đó về sau, mỗi lần code trên GitHub thay đổi, Cloudflare tự dựng lại và cập nhật game.

**Chi phí:** 0đ trên gói Workers Free. Một nhóm bạn chơi vài ván mỗi ngày dùng rất ít so với hạn mức miễn phí. Nếu vượt hạn mức trong ngày, thao tác sẽ báo lỗi chứ không tự trừ tiền; hạn mức reset lúc 7h sáng giờ Việt Nam.

## Cách chơi

- **Tạo phòng:** nhập tên → **Tạo phòng mới** → gửi link mời (nút **Sao chép link** hoặc **Chia sẻ**).
- **Phòng chờ:** mỗi người chọn màu quân. Chủ phòng chọn có dùng Xúc xắc tốc độ hay không, chọn cách tính thắng, rồi bấm **Bắt đầu ván** (2–6 người).
- **Thứ tự đi:** máy tự tung xúc xắc cho từng người, ai điểm cao nhất đi trước.
- **Rớt mạng / tải lại trang:** mở lại link là quay về đúng chỗ ngồi, ván không mất.
- **Người vào khi ván đang chơi:** chỉ được xem. Ván sau chủ phòng mở lại phòng chờ thì vào chơi được.

## Luật đã cài đặt

| Luật | Cách game xử lý |
|---|---|
| Tiền | 15M mỗi người, 16M nếu dùng Xúc xắc tốc độ. Qua ô BẮT ĐẦU nhận 2M. Ngân hàng (Thủ Quỹ) do hệ thống tự làm. |
| Mua đất | Dừng ở ô chưa có chủ được mua theo giá ghi trên ô. Không mua (hoặc không đủ tiền) thì **đấu giá ngay**, mọi người cùng tham gia, kể cả người vừa từ chối và người đang ở tù. |
| Đấu giá | Giá khởi điểm 100k, bước giá 10k. Phiên mở 15 giây; mỗi lần có người trả giá, đồng hồ đặt lại 10 giây. Ai rời phiên thì không vào lại được. Không ai trả giá thì đất vẫn thuộc Ngân hàng. |
| Tiền thuê | Theo thẻ đất. Đủ bộ màu mà chưa xây thì x2 (kể cả có ô trong bộ đang thế chấp). Nhà ga 250k / 500k / 1M / 2M. Công ty: tung lại 2 xúc xắc, 40k × điểm (1 công ty) hoặc 100k × điểm (2 công ty). Đất thế chấp không thu tiền thuê. |
| Tung đôi | Được tung thêm. Đôi 3 lần liên tiếp thì vào tù ngay. |
| Tù | Ra bằng 3 cách: nộp 500k ở đầu lượt, dùng thẻ Ra tù, hoặc tung được đôi (đi theo số đó, không được tung thêm). Lượt thứ 3 vẫn không ra đôi thì bắt buộc nộp 500k và đi tiếp. Ở tù vẫn thu tiền thuê, đấu giá, xây nhà, thế chấp, giao dịch. |
| Xây nhà | Phải đủ bộ màu, không ô nào thế chấp, xây đều, tối đa 4 nhà rồi lên khách sạn. Xây được **bất cứ lúc nào**, không cần chờ tới lượt. Kho có 32 nhà, 12 khách sạn. |
| Bán nhà | 50% giá mua, phải bán đều. Bán khách sạn thì ô trở về 4 nhà. |
| Thế chấp | Nhận 50% giá đất. Chỉ thế chấp được khi cả bộ màu không có nhà. Giải chấp trả giá thế chấp + 10%. |
| Giao dịch | Mọi người gửi đề nghị cho nhau **bất cứ lúc nào**: tiền, đất trống, thẻ Ra tù. Bên nhận đồng ý, từ chối hoặc trả giá lại. Nhận đất đang thế chấp thì phải chọn ngay: giải chấp (giá thế chấp + 10%) hoặc giữ thế chấp (trả phí 10%). |
| Nợ | Không đủ tiền trả thì số dư bị âm. Phải bán nhà / thế chấp để trả nợ trước khi tung xúc xắc hoặc kết thúc lượt; không đủ thì tuyên bố phá sản. |
| Phá sản | Nợ người chơi: toàn bộ tiền, đất (giữ nguyên trạng thái thế chấp), thẻ Ra tù chuyển cho chủ nợ; nhà được quy ra 50% giá trị. Nợ Ngân hàng: đất trả về Ngân hàng và đem đấu giá lần lượt. |
| Kết thúc | Chủ phòng chọn trong phòng chờ: **Tổng tài sản** (mặc định) hoặc **Chỉ tiền mặt**: có người phá sản là ván kết thúc, xếp hạng người còn lại. **Chơi tới người cuối cùng**: chơi tới khi chỉ còn 1 người. Chủ phòng cũng có thể kết thúc ván bất cứ lúc nào để tính điểm. |
| Xúc xắc tốc độ | Dùng từ lượt sau lần đầu đi qua BẮT ĐẦU, không dùng khi ở tù. Mặt 1-2-3: cộng thêm bước. Xe buýt: chọn đi theo 1 viên trắng hoặc tổng 2 viên. Ngài Monopoly: xử lý ô vừa tới, rồi tiến tới ô đất trống gần nhất để mua/đấu giá; hết đất trống thì tới ô đất (chưa thế chấp) của đối thủ gần nhất và trả tiền thuê. 3 viên giống nhau: đi tới ô bất kỳ. |

### Những điểm luật gốc chưa nói rõ, game chọn cách sau

- **3 viên giống nhau** (Xúc xắc tốc độ): đi tới ô bất kỳ rồi **kết thúc lượt**, không được tung thêm dù 2 viên trắng là đôi.
- **Xúc xắc tốc độ có 6 mặt:** 1, 2, 3, Ngài Monopoly, Ngài Monopoly, Xe buýt. Theo hiểu biết của mình đây là cấu tạo của xúc xắc đỏ trong hộp thật, nhưng chưa đối chiếu với hộp.
- **Hết nhà / khách sạn trong kho:** ai bấm xây trước thì được trước. Phần "đấu giá căn nhà cuối cùng" chưa làm.
- **Bán khách sạn khi kho không đủ 4 nhà để đổi:** ô chỉ giữ số nhà kho còn, phần chênh lệch được trả tiền theo giá 50%.
- **Đấu giá có đồng hồ** thay cho việc Thủ Quỹ hô giá. Hết giờ mà không còn ai trả thì người trả cao nhất thắng.

## Cấu trúc code

```
public/        Giao diện (chạy trên trình duyệt)
  index.html   Trang duy nhất
  style.css    Giao diện
  app.js       Hiển thị, gửi thao tác tới máy chủ
  data.js      Bàn cờ, giá đất, 32 thẻ Cơ Hội / Khí Vận (dùng chung với máy chủ)
src/           Máy chủ (chạy trên Cloudflare)
  index.js     Tạo phòng, chuyển kết nối tới đúng phòng
  room.js      Mỗi phòng là một Durable Object: giữ kết nối, lưu ván, hẹn giờ đấu giá
  engine.js    Toàn bộ luật chơi
test/          Kiểm thử luật, mô phỏng ván ngẫu nhiên, chạy thử nhiều người
wrangler.toml  Cấu hình Cloudflare
```

Muốn đổi tên ô đất, giá, nội dung thẻ: sửa `public/data.js`. Tiền tính theo đơn vị nghìn (600 = 600k, 2000 = 2M).

## Dành cho lập trình viên

```bash
npm install
npm run dev     # chạy thử trên máy tại http://localhost:8787
npm test        # 21 bài kiểm tra luật + 50 ván mô phỏng ngẫu nhiên
node test/e2e.mjs http://localhost:8787   # 3 người chơi giả lập qua mạng (cần đang chạy npm run dev)
```

Dựa trên ý tưởng và dữ liệu luật của [intrepidcoder/monopoly](https://github.com/intrepidcoder/monopoly) (MIT), viết lại toàn bộ để chơi nhiều người qua mạng.
