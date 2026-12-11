# Chính sách quyền riêng tư · Lịch Gọn

Lịch Gọn được xây dựng theo nguyên tắc **chạy tại máy (Local-First)** và **không thu thập dữ liệu người dùng**.

## 1. Dữ liệu được lưu ở đâu?
- Toàn bộ công việc, thời khóa biểu, nhật ký và cấu hình hiển thị được lưu **duy nhất trên trình duyệt của bạn** (`localStorage` của trang web và `chrome.storage.local` của tiện ích).
- Dự án **không có máy chủ backend**, không có hệ thống phân tích hành vi (analytics) và không gửi dữ liệu lịch của bạn về tác giả.

## 2. Giải thích từng quyền của Extension
- `activeTab` & `scripting`: Chỉ chạy khi bạn bấm vào biểu tượng Lịch Gọn để ghép trang lịch, khi bạn dùng công cụ chọn vùng trực quan (Visual Picker), hoặc khi bạn bấm **Cập nhật lịch** để đọc nội dung từ các nguồn bạn đã khai báo.
- `storage`: Lưu danh sách nguồn đã duyệt và mốc nhắc lịch cục bộ trong trình duyệt.
- `optional_host_permissions` (`https://*/*`, `http://*/*`): Chỉ xin quyền từng tên miền riêng lẻ sau khi bạn xác nhận ở màn hình duyệt nguồn (`allow.html`), và tự động thu hồi quyền khi bạn gỡ nguồn hoặc ngắt kết nối.
- `alarms` & `notifications`: Dùng để đặt lịch nhắc trước giờ học / hạn nộp và hiển thị thông báo trên máy tính theo thời gian bạn cài đặt.

## 3. Chế độ AI tùy chọn (Mặc định TẮT)
- Mặc định Lịch Gọn phân tích tin nhắn bằng quy tắc cục bộ, không gọi bất kỳ API AI nào.
- Nếu bạn chủ động bật tính năng AI (Gemini API hoặc Ollama local) trong **Cài đặt**:
  - API Key Gemini được lưu riêng trong trình duyệt của bạn (`lich-gon.ai.key`) và **không bao giờ** đi kèm vào tệp sao lưu JSON.
  - Nội dung tin nhắn/hình ảnh bạn quét chỉ được gửi trực tiếp từ trình duyệt của bạn tới nhà cung cấp AI bạn chọn.
