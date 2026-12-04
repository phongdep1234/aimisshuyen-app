# AI Miss Huyền

App trợ lý cho giáo viên tiếng Anh (Android APK + iPhone IPA), dùng máy chủ AI tương thích OpenAI (FreeLLMAPI).

- **Hỏi đáp**: chat với AI, lưu lịch sử.
- **Ảnh thông báo**: AI viết lại bài tập về nhà, app dựng thành ảnh PNG để gửi lớp.
- **Soạn đề**: mô tả đề → AI soạn → xem trước, sửa → xuất file Word (.docx).

Sửa giao diện trong `src/`, rồi chạy `npm install && npm run build` để tạo lại `web/index.html`.
GitHub Actions tự build APK và IPA (chưa ký) mỗi lần push.
