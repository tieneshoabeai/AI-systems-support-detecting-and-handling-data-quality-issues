# BE – Error Correction and Debugging

## DB-01. Không chạy được `pnpm run start:dev`
- **Ngày / phiên:** 24/11/2026, `96158781`
- **Prompt:** "pnpm run start:dev tui chạy lệnh này không được, tại sao vậy?"
- **Nguyên nhân AI tìm ra:** `pnpm-workspace.yaml` còn chữ mẫu trong `allowBuilds`; pnpm 11 tự chạy install rồi báo `ERR_PNPM_IGNORED_BUILDS`.
- **Cách sửa:** Cho phép `@parcel/watcher` và `unrs-resolver`, chặn `@scarf/scarf`.
- **Kết quả:** NestJS khởi động được. Còn lỗi AI worker `fetch failed`, AI chưa kiểm tra kỹ.

## DB-02. Gửi link backend thì báo lỗi
- **Ngày / phiên:** 24/11/2026, `96158781`
- **Prompt:** (kèm ảnh) "Sao nó bị lỗi và tui không gửi được backend?"
- **Nguyên nhân AI tìm ra:** Mở nhầm đường dẫn `/`; mọi API nằm dưới `/api/v1`.
- **Kết quả:** Gọi đúng đường dẫn Swagger nhận 200. AI lưu ý thêm CORS khi FE ở tên miền khác.

## DB-03. Ghép nhánh mà vẫn chạy ổn định
- **Ngày / phiên:** 26/11/2026, `39b17e91`
- **Prompt:** "Nhánh BE của Hòa đang chuẩn nhất. Ở nhánh backend tui đã sửa code để chạy test tốt hơn nên phát sinh lỗi. Hãy tìm giao điểm giữa phần tui và Hòa để cả hai chạy ổn định."
- **AI trả lời:** Tạo nhánh từ bản của Hòa, chỉ thêm 4 commit (`48cf984`, `184e185`, `a4a97ab`, `5159ea8`); bỏ bản cache biểu đồ cũ vì Hòa đã viết lại `data-view`.
- **Kết quả:** tsc sạch, unit + kiến trúc 1280 đạt và 1 bỏ qua, E2E 103/103, integration 193/196. Ba ca `cascade-delete` chưa sửa; AI suy từ diff là lỗi có sẵn và chưa chạy lại trên nhánh gốc để đối chứng.

## DB-04. API xem chi tiết lỗi "bị mất"
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** Xem PD-05.
- **Cách tìm nguyên nhân:** So metadata của mọi route trước và sau khi làm phẳng: 84/84 giống hệt. Vậy API chưa từng có trên nhánh này.
- **Kết quả:** Bổ sung API ở PD-05 thay vì hoàn tác bản làm phẳng.

## DB-05. Lỗi 500 khi upload sai định dạng và mã 429
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** "Làm số 1 và số 3." (số 1 là hai lỗi này) rồi "Hãy undo, quay lại commit vừa push đi."
- **Nguyên nhân AI tìm ra:** `busboy()` ném lỗi ngay khi khởi tạo nên thành 500; `ThrottlerException` trả chuỗi nên không được gán `LIMIT_EXCEEDED`.
- **Kết quả:** AI đã sửa thử, unit 1300 và E2E 120 đạt, nhưng **đã hoàn tác theo yêu cầu**. Hai lỗi vẫn còn.
