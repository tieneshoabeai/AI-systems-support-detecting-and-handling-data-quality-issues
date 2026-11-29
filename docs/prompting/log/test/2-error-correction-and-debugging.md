# Test – Error Correction and Debugging

## T-05. Unit test lỗi vì thiếu Redis (BE)
- **Ngày / phiên:** 25/11/2026, `baf5f963`
- **Prompt:** "Chạy unit test với coverage đi."
- **Lỗi:** Lần đầu 1 ca đỏ trong `group1-infra.spec.ts`: `spawn redis-server ENOENT`, rồi quá 5 giây.
- **Nguyên nhân:** Test tự bật `redis-server` khi không có `REDIS_URL`, còn máy không cài binary này.
- **Cách sửa:** Chạy Redis tạm bằng Docker và truyền `REDIS_URL`.
- **Kết quả:** 69/69 suite, 1091 đạt, 1 bỏ qua, 30,3 giây.

| Coverage | % | Đã phủ / tổng |
|---|---:|---:|
| Statements | 59,99 | 7265 / 12110 |
| Branches | 44,58 | 3132 / 7025 |
| Functions | 50,78 | 1103 / 2172 |
| Lines | 60,95 | 6384 / 10474 |

## T-06. Integration không dựng được hạ tầng (BE)
- **Ngày / phiên:** 25/11/2026, `baf5f963`
- **Prompt:** "Chạy integration test luôn đi."
- **Lỗi:** Chỉ 135/138 đạt, 3 ca MinIO lỗi.
- **Nguyên nhân:** Image `minio/minio` không tải được. Replica set khởi tạo không tham số đăng ký theo hostname trong container, nên máy host không kết nối được.
- **Cách sửa:** Thay bằng SeaweedFS (tương thích S3), dùng `directConnection=true`.
- **Kết quả:** 7/7 suite, 138/138 test, 11,9 giây. Script hạ tầng được sửa sau đó ở commit `5159ea8`.

## T-07. Ba ca `cascade-delete` lỗi (BE)
- **Ngày / phiên:** 26/11 và 29/11/2026, `39b17e91`, `316d93dc`
- **Prompt:** Xem [DB-03](../BE/2-error-correction-and-debugging.md) và T-03.
- **Triệu chứng:** Integration 193/196 sau khi ghép nhánh. Ba ca ở nhóm "R2 down": số lần trừ `storage_used` nhiều hơn mong đợi.
- **Đối chiếu:** Trước và sau refactor, cũng như sau khi thêm API, đúng 3 ca này lỗi.
- **Kết quả:** Chưa sửa. Không có ca lỗi mới nào xuất hiện.

## T-08. Test FE quá giờ ngẫu nhiên (FE)
- **Ngày:** 03–04/11/2026
- **Triệu chứng:** Chạy toàn bộ thì một test bất kỳ quá 5000 ms, chạy lẻ lại đạt.
- **Nguyên nhân:** 27 môi trường jsdom tranh CPU trên máy 4 nhân / 8 GB RAM.
- **Đã thử:** Tăng timeout (loại vì che triệu chứng), `isolate: false` (tệ hơn), `maxThreads: 2` (vẫn lỗi).
- **Cách sửa:** `fileParallelism: false`.
- **Kết quả:** 6 lần chạy liên tiếp không lỗi, 382 ca đạt. Commit `b9aa576`, `fdc5ca0`.

## T-09. Chín ca test 3D lỗi (FE)
- **Ngày:** 17/11/2026
- **Triệu chứng:** 855 đạt, 9 lỗi trên 864 ca.
- **Nguyên nhân:** Commit `714bfa8` đổi kiến trúc tháp nhưng test và fixture chưa đổi theo.
- **Quyết định:** Giữ thiết kế hiện tại, chỉ sửa test và fixture; không bỏ qua ca nào.
- **Kết quả:** 71 file, 864/864 ca đạt.
- **Nguồn:** `src/frontend/.agents/testing-coverage/batch4-report.md`
