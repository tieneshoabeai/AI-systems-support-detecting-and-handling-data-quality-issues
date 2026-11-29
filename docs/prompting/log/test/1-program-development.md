# Test – Program Development

## T-01. Lập kế hoạch kiểm thử (BE)
- **Ngày / phiên:** 25/11/2026, `baf5f963`
- **Prompt:** "Trước khi test, hãy giúp tui biết cần test gì (Grafana, Prometheus, k6 các kiểu) để note lại: unit test như nào, e2e test, đóng gói Docker và deploy như nào, kiểm thử về author, k6 test performance. Cùng tui lên kế hoạch test lại."
- **AI đề xuất:** Năm lớp: unit, integration, E2E, phân quyền theo OWASP API 2023, k6 kèm Grafana.
- **AI phát hiện trước khi làm:**
  - 12 file E2E có sẵn dùng controller thật nhưng handler giả lập, chưa phải E2E toàn hệ thống.
  - 48 ca phân quyền chỉ kiểm ở tầng CASL, chưa gọi qua HTTP.
  - Repo chưa có Dockerfile và app không có `/metrics`.
- **Quyết định:** Đóng gói bằng Docker, viết E2E bằng Jest + supertest, đo k6 cùng tài nguyên máy. Chỉ thêm file mới ngoài `src/`.

## T-02. E2E trên toàn hệ thống (BE)
- **Ngày / phiên:** 25/11/2026, `baf5f963`
- **Prompt:** "Ok viết tiếp e2e-live đi."
- **AI làm:** Bộ `test/e2e-live/` gọi vào app thật ở cổng 3100.

| Nhóm | Nội dung |
|---|---|
| Hành trình | 12 bước: health, đăng ký, workspace, upload CSV, upload trùng (409), phân trang, phân tích, job AI, feedback, PDF, refresh token cũ (401), xóa project |
| API1 (BOLA) | 8 ca: người lạ truy cập dữ liệu của người khác → 403/404 |
| API2 | 3 ca: không token, token sai chữ ký, token hết hạn → 401 |
| API5 (BFLA) | 3 ca: analyst gọi `/admin/*` → 403, admin → 200 |
| Vai trò | 11 ca: viewer, member, owner |
| Nghiệp vụ | 1 ca: admin không được gửi feedback |

- **Kết quả:** 39/39 ca đạt, khoảng 49 giây; tsc và ESLint sạch.
- **Giới hạn:** Trong 39 ca có 1 ca `it.failing` ghi lại hạn chế đã biết: sau khi logout, access token vẫn dùng được. Chưa phủ quyền của kết nối socket và giới hạn 100 lần đăng nhập/giờ.

## T-03. Test cho API xem chi tiết lỗi (BE)
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** "Hãy kiểm thử và rà soát lại tất cả API trước khi sửa và sau khi sửa. Tui thấy API xem chi tiết lỗi bị mất rồi, fix đi."
- **AI làm:** 15 ca unit, 8 ca E2E (dùng PoliciesGuard và CASL thật), 2 ca integration.
- **Kết quả:** Chủ project 200, người ngoài 403, chưa đăng nhập 401, tham số sai 400. Giá trị mẫu được che. Commit `30badaa`.

## T-04. E2E trình duyệt (FE)
- **Phạm vi:** Viết lại kịch bản ghi sẵn thành 3 spec Playwright: sẵn sàng của bản demo, đăng nhập sai rồi phục hồi, đổi và lưu giao diện sáng/tối.
- **Kết quả:** Seed chạy lặp 3/3 đạt; 3 spec đạt 3/3, không bỏ qua ca nào. Review không thấy lỗi P0, P1, P2 trong phạm vi đã làm.
- **Giới hạn:** Còn 8 nhóm kịch bản chưa làm; chưa kiểm tra lưu dữ liệu ở backend và hiển thị shader.
- **Nguồn:** `src/frontend/.agents/testing-e2e/conversion-review.md`
