# FlexSchedule (Lịch Gọn) · Dynamic Schedule Sync (v0.6.0)

> **Local-first dynamic daily planner & Chrome/Edge Extension** — Tự động gom lịch học, deadline từ **Zalo Web**, **Moodle/UTExLMS**, **cổng đào tạo** và **bảng công việc trên web** về một lịch trình biến động duy nhất, tự xếp việc linh hoạt quanh các khung giờ cố định.

- **Dùng thử trực tuyến (Live Demo):** [https://tule9807.github.io/flex-schedule-sync/](https://tule9807.github.io/flex-schedule-sync/)
- **Tải gói tiện ích (Extension `.zip`):** [GitHub Releases](https://github.com/tule9807/flex-schedule-sync/releases)
- **Tác giả:** Lê Ngọc Tú ([@tule9807](https://github.com/tule9807))
- **Giấy phép:** [GNU AGPL-3.0](LICENSE) · **Quyền riêng tư:** [PRIVACY.md](PRIVACY.md)

Mỗi người dùng chạy hoàn toàn cục bộ trong hồ sơ trình duyệt của riêng mình — **không cần máy chủ ứng dụng**, không lưu mật khẩu bên thứ ba.

## Giao diện ứng dụng

| Giao diện Sáng (Light Mode) | Giao diện Tối (Dark Mode) |
| :---: | :---: |
| ![FlexSchedule Light Mode](docs/screenshots/light-day.png) | ![FlexSchedule Dark Mode](docs/screenshots/dark-day.png) |

### Chế độ Dòng thời gian (Timeline View)

![FlexSchedule Timeline View](docs/screenshots/timeline-view.png)

## Tính năng nổi bật ở v0.6.0

- **Trải nghiệm mượt ngay từ lần mở đầu tiên**:
  - **Hướng dẫn bắt đầu 3 bước (Onboarding)** tự ẩn khi đã có lịch, thay thế các thẻ thống kê rỗng `0/0`.
  - **Ô Thêm nhanh 1 dòng (Quick Add)**: gõ *"Họp nhóm 19h thứ 5 60p"* hoặc *"Nộp báo cáo 15/01 18h"* rồi nhấn `Enter` → tự tách ngày giờ và **tự động xếp giờ trống ngay** cho việc linh hoạt.
  - **Bảng tiến độ đồng bộ trực quan**: hiển thị trạng thái từng nguồn theo thời gian thực (`⏳ Đang đọc`, `✓ Xong`, `⚠ Đọc một phần`, `✗ Lỗi`), có nút **Dừng cập nhật** và nút **Mở trang đăng nhập ↗** khi phiên hết hạn.
  - **Duyệt hàng loạt 1 lần duy nhất** khi chọn nhiều nhóm Zalo cùng lúc (không mở nhiều tab xác nhận), giao diện **Cài đặt chia 3 tab gọn** (*Lịch & Giao diện*, *Trợ lý AI*, *Sao lưu & Xuất lịch*), và nút **Xuất lịch ra `.ics`** để xem trên Google / Apple Calendar điện thoại.
- **Tự động hóa không cần mở sẵn nhiều tab (v0.5+)**:
  - **Web mẹ → tự đọc ngầm nhiều trang con** (ví dụ trang tổng Moodle `/my/` → tự đọc ngầm các môn/bài tập con trong 1 tab nền ẩn).
  - **Zalo Web tự mở tab nền & tự tìm kiếm nhóm/người dùng** (kèm tên người gửi cho AI), **Chọn nhanh nhiều nhóm Zalo**, **AI thay thế regex & chỉ gửi tin nhắn mới** (hỗ trợ Gemini API cá nhân hoặc Ollama local), **Duyệt nhanh 1-click / Duyệt tất cả**, **Dời việc chưa xong sang mai (1-click)**, **Lịch lặp định kỳ**, tự đồng bộ nền `.ics` mỗi 6 giờ và nhắc đồng bộ sau 48 giờ.
- **Bảo mật & Kiến trúc (v0.4+)**: Thu hồi quyền tên miền tự động khi gỡ nguồn/ngắt kết nối (`chrome.permissions.remove`), khóa chặt ghép nối về đúng trang chính thức, CSP chặt, xuất bản sao lưu đã ẩn thông tin nhạy cảm, **Visual Element Picker** chọn vùng trực quan trên web, đóng gói sạch bằng `node scripts/pack-extension.cjs`.

## Cách sử dụng nhanh (Không cần cài Node.js hay chạy file .cmd)

1. **Tải tiện ích:** Tải gói `flex-schedule-sync-extension-v0.6.0.zip` tại [GitHub Releases](https://github.com/tule9807/flex-schedule-sync/releases) và giải nén.
2. **Nạp vào Chrome / Edge:** Mở `chrome://extensions` hoặc `edge://extensions`, bật **Chế độ dành cho nhà phát triển**, chọn **Tải tiện ích đã giải nén** và trỏ vào thư mục chứa `manifest.json`.
3. **Mở FlexSchedule theo 1 trong 2 cách (không cần mở terminal):**
   - **Cách 1 (Độc lập 1-click — tiện nhất):** Bấm trực tiếp biểu tượng **FlexSchedule** trên thanh công cụ trình duyệt ở bất kỳ tab nào → trang lịch mở ngay, đã có sẵn quyền đọc Zalo/web mà không cần bước ghép nối.
   - **Cách 2 (Bản Web trên GitHub Pages):** Mở [https://tule9807.github.io/flex-schedule-sync/](https://tule9807.github.io/flex-schedule-sync/) rồi bấm biểu tượng **FlexSchedule** trên thanh công cụ ngay tại tab đó để ghép kết nối.
4. Vào **Nguồn lịch**, bấm **Chọn nhanh nhóm Zalo** hoặc **Thêm nguồn** (dùng mẫu cấu hình có sẵn), rồi bấm **Cập nhật lịch**.

Khi mất mạng, trang lịch vẫn mở và chỉnh sửa bình thường. Hãy dùng **Cài đặt → Sao lưu & Xuất lịch** để tải tệp `.json` định kỳ hoặc xuất tệp `.ics` sang điện thoại.

### Dành cho nhà phát triển chạy cục bộ (`serve.cjs`)

Nếu muốn phát triển và chỉnh sửa mã nguồn trên máy với Node.js 22 trở lên, chạy `node serve.cjs --open` (hoặc `Mo Lich Gon.cmd` trên Windows) tại `http://127.0.0.1:43157` (mọi truy cập `localhost:43157` được tự động chuyển hướng sang `127.0.0.1:43157` để không bị lệch dữ liệu).

Muốn thử một thay đổi thật trên dữ liệu mẫu, vào **Nguồn lịch → Nhập tệp CSV / ICS**, chọn `examples/lich-mau.csv`. Sau đó bấm **Nhập lại tệp** trên đúng thẻ nguồn và chọn `examples/doi-han.csv`. Hạn báo cáo ngày 15/01/2027 sẽ đổi từ 21:00 thành 18:00, còn buổi họp ngày 12/01 đổi từ 14:00 thành 14:30. Trong **Tất cả công việc** vẫn chỉ có ba mục của nguồn này.

## Kết nối từng nguồn

| Nguồn | Thiết lập | Phạm vi hỗ trợ |
| --- | --- | --- |
| Zalo Web | Mở `chat.zalo.me`, chọn nhóm, nhập đúng tên và ngày bắt đầu. Tạo mỗi nhóm thành một nguồn riêng. | Lần đầu quét từ mốc đã chọn. Lần sau quét 72 giờ gần nhất. Nút **Đọc bù** đọc từ lần phủ đủ gần nhất hoặc từ mốc ban đầu. Tiện ích thử cuộn lịch sử trong vùng hội thoại, báo thiếu nếu chưa phủ đủ ngày hoặc gặp tin thiếu thời gian. |
| UTExLMS / Moodle | Dán URL trang bài tập, quiz, danh sách sự kiện hoặc bảng có hạn. Nếu trường có chức năng xuất lịch, có thể nhập tệp hoặc dùng đường dẫn iCalendar và chọn **Dùng ngày sự kiện làm hạn nộp**. | Nhận diện ngày ở trang hoạt động và danh sách sự kiện có cấu trúc được hỗ trợ. Mỗi URL là một nguồn. |
| UTE Online | Đăng nhập, mở đúng học kỳ/tuần và màn hình thời khóa biểu. Dán URL vào nguồn **Thời khóa biểu UTE Online**. | Đọc bảng có ngày/giờ hoặc lưới tuần có ngày xác định. Nếu bảng chỉ ghi tiết, nhập giờ các tiết trong **Cấu hình vùng đọc và cột dữ liệu** theo lịch chính thức. Với tuần được chọn bằng bộ lọc trên trang, giữ tab đúng tuần đang mở và bỏ chọn tải lại URL. |
| Web công ty hoặc trường khác | Chọn **Bảng công việc trên web**, dán URL danh sách việc của bạn. Có thể ánh xạ cột bảng hoặc điền bộ chọn CSS cho từng thẻ, tên việc và ngày. | Hỗ trợ bảng HTML và danh sách dạng thẻ có tên và ngày hoặc hạn. Nên dùng cột ID riêng để nhận ra việc khi đổi tên hoặc đổi lịch. Trang vẽ bằng canvas hoặc dữ liệu trong iframe cần bộ đọc riêng. |
| iCalendar | Nhập tệp `.ics` hoặc thêm URL của luồng lịch. Có thể dùng URL iCal do công cụ lịch như Google Calendar cung cấp. | Hỗ trợ sự kiện, hạn việc, giờ UTC, múi giờ IANA, sự kiện cả ngày và lịch hằng tuần phổ biến trong 6 tháng tới. Dạng lặp chưa hỗ trợ được liệt kê trong cảnh báo. |
| CSV | Nhập CSV UTF-8 có dòng tiêu đề. Khi có bản mới, bấm **Nhập lại tệp** ở đúng nguồn. | Cột mẫu gồm `id,title,kind,start,due,minutes,location`. Giá trị `kind` dùng `task` hoặc `fixed`. Giờ cục bộ dùng dạng `2027-01-15T18:00`, hạn chỉ có ngày dùng `2027-01-15`. |

**Nhiều nhóm Zalo trên cùng một tab.** Tùy chọn *Cho phép mở nhóm này từ danh sách hội thoại đang hiển thị* cho phép tiện ích chọn nhóm khi tìm thấy đúng một tên khớp và kiểm tra lại tiêu đề trước khi đọc. Việc mở hội thoại có thể làm Zalo đánh dấu đã đọc. Nếu nhóm nằm ngoài danh sách đã tải, bị trùng tên hoặc giao diện Zalo thay đổi, hãy mở đúng nhóm và bấm **Cập nhật nguồn**. Có thể chỉnh riêng bộ chọn tên nhóm, vùng hội thoại, từng tin và nội dung. Bản này đọc tin văn bản có mốc thời gian nhận diện được.

**Dữ liệu mới trên web.** Nguồn web công việc và Moodle mặc định tải URL trong tab tạm bằng phiên đăng nhập hiện có rồi đóng tab đó sau khi đọc. Với bộ lọc, tuần hoặc dữ liệu chỉ có trong tab hiện tại, bỏ chọn tùy chọn tải lại URL. Khi đó nút cập nhật đọc nội dung trang đang hiển thị. Nếu trang yêu cầu đăng nhập hoặc VPN, mở nguồn trong cùng hồ sơ trình duyệt và hoàn tất truy cập trước.

## Quy tắc cập nhật và xếp lịch

- Mỗi bản ghi có danh tính theo nguồn. Đọc lại cùng ID và cùng nội dung không tạo thêm việc. Mục đã hoàn thành hoặc hủy giữ trạng thái đó. Khi nguồn tạm thiếu một dòng, ứng dụng giữ lịch hiện có.
- Tên việc, hạn chót, giờ dự định làm và số phút còn lại được lưu riêng. Bạn có thể thêm, sửa, dời, ghim giờ và hủy việc. **Tạm dừng** cho phép nhập số phút còn lại trước khi tìm khung giờ mới.
- Nguồn có cấu trúc và thông báo Zalo có cú pháp rõ có thể cập nhật ngay. Ví dụ `Deadline: Báo cáo tuần | 15/01/2027 18:00` hoặc `Hạn nộp Báo cáo tuần dời sang 18h ngày 15/01/2027`. Nhận diện tiếng Việt ở bản này dùng quy tắc, có thể bỏ sót cách diễn đạt lạ. Tin nghi vấn hoặc chưa rõ mục đích vào **Chờ xác nhận** khi nhận diện được là tin về lịch. Tại đây bạn chọn tạo mới, nối với việc đang có hoặc bỏ qua.
- Khi hai nguồn cùng tên việc nhưng đưa thông tin khác nhau, ứng dụng đưa ra đối chiếu. Ví dụ LMS vẫn đóng lúc 18:00 trong khi nhóm lớp báo gia hạn. Lịch tuần thiếu mã buổi được đưa ra duyệt để tránh gộp nhầm.
- Việc linh hoạt được xếp vào khung 08:00–21:00 trong 31 ngày tới theo hạn gần nhất, với bước 15 phút. Bộ xếp lịch ưu tiên giữ giờ hợp lệ đang có, giữ các khung ghim và lịch cứng, báo số việc thiếu chỗ trước hạn.
- Nguồn chưa đọc được và cảnh báo đọc một phần xuất hiện ở thẻ nguồn và nhật ký. Khả năng nhận diện phụ thuộc giao diện, cấu trúc thời gian và các phần đã tải của trang. Bản đầu chưa có bộ đọc hộp thư Gmail, Messenger, ảnh hoặc nội dung PDF.

## Dữ liệu của từng người

Trang web lưu checklist, danh sách nguồn, URL riêng và các trích đoạn cần xác nhận vào bộ nhớ của chính trang trong hồ sơ trình duyệt. Tiện ích lưu riêng cấu hình nguồn bạn cho phép trang đó đọc. Việc ghép diễn ra khi chính bạn bấm biểu tượng tiện ích ở trang lịch. Gỡ nguồn sẽ xóa quyền đồng bộ nguồn đó trên web. Bạn có thể ngắt ghép trong mục **Nguồn lịch** và quản lý quyền tên miền ở trang quản lý tiện ích của trình duyệt.

Máy chủ web cung cấp tệp giao diện. Khi bạn bấm cập nhật, tiện ích đọc nguồn trên laptop và gửi kết quả trực tiếp cho tab web đã ghép. Người dùng trên các hồ sơ trình duyệt khác có dữ liệu riêng.

Nếu chia sẻ dự án, đưa lên GitHub các tệp mã và ví dụ giả lập trong repo. Giữ các URL iCal cá nhân, bản xuất dữ liệu thật, tên nhóm nội bộ và ảnh chụp tài khoản ở ngoài repo.

## Kiểm thử và mở rộng

Chạy bộ kiểm thử và đóng gói tiện ích bằng Node.js 22 trở lên từ thư mục dự án.

```sh
node --test test/planner.test.cjs
node scripts/pack-extension.cjs
```

Để thử một trang HTML như nguồn công ty, có thể dùng `python -m http.server 8000 --bind 127.0.0.1` trong thư mục dự án, rồi thêm nguồn `http://127.0.0.1:8000/examples/bang-cong-viec.html` từ tiện ích.

- `app/connect.js` đọc nguồn trong tab đã cấp quyền hoặc qua luồng ICS.
- `app/importers.js` chuyển nội dung thành các mục lịch có khóa, loại, thời điểm, thời lượng và trạng thái cần duyệt.
- `app/core.js` đối chiếu thay đổi và xếp lịch.
- `app/ui.js` quản lý checklist, nguồn, hàng chờ và lưu trữ.
- `test/` và `examples/` chứa các tình huống thử bằng dữ liệu giả lập.

Bản này đã được thử bằng trang mô phỏng, gồm ghép website với tiện ích, duyệt nguồn, cập nhật hạn và mở lại khi ngoại tuyến. Khi bổ sung bộ đọc cho trường hoặc công ty, hãy dùng cấu trúc HTML đã ẩn danh để kiểm thử thay đổi giao diện.

## Tác giả và giấy phép

- **Bản quyền:** `Copyright (c) 2026 Lê Ngọc Tú` ([@tule9807](https://github.com/tule9807)) — xem thêm [NOTICE](NOTICE).
- **Giấy phép:** Mã nguồn của FlexSchedule (Lịch Gọn) phát hành theo giấy phép **GNU Affero General Public License v3.0 (AGPL-3.0)**. Xem nguyên văn tại [LICENSE](LICENSE).
- Biểu tượng [Lucide](https://github.com/lucide-icons/lucide) và phông [Spectral](https://github.com/google/fonts/tree/main/ofl/spectral) đi kèm giấy phép trong `app/assets/`.
- Nếu fork dự án sang tên miền khác, cập nhật `externally_connectable.matches` trong `manifest.json` và `OFFICIAL_SITE` / `CUSTOM_ORIGINS` trong `app/background.js`.

