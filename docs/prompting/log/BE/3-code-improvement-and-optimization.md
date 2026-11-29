# BE – Code Improvement and Optimization

## CI-01. Chọn cấu trúc phẳng (refactor)
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** "Nếu muốn dùng cấu trúc phẳng cho hết dự án thì sao?" rồi "Tui cần theo phương án B, tức 13 module theo Simple."
- **AI trả lời:** Làm được nhưng khuyên không nên: mất lớp kiểm tra kiến trúc tự động, service lớn, phải viết lại phần báo cáo về Hexagonal.
- **Quyết định của người làm:** Vẫn chọn phương án B. Lý do và đánh đổi ghi trong [ADR-0003](../../../adr/0003-all-simple-modular-monolith.md).

## CI-02. Chốt lại cách hiểu Modular Monolith (refactor)
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** Đưa cây thư mục 4 tầng và hỏi ý kiến; sau đó "Chia modular nhưng mỗi module là monolith" và "Các module là làm phẳng hết nha."
- **AI trả lời:** Ban đầu đề xuất chia thư mục cho `analysis` và `datasets`. Sau khi được nhắc lại, AI bỏ phần đó.
- **Kết quả:** Cả 13 module phẳng, gọi nhau qua `index.ts`.

## CI-03. Chia bước nhỏ, AI viết, AI khác kiểm (refactor)
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** "Quy trình là agy code, bạn mô tả và tui duyệt, bạn prompt cho agy làm, sau đó bạn kiểm thử lại hết sau từng bước nhỏ."
- **Cách làm:** Gói A dọn comment và lint; B là README module; C là ADR và tài liệu. Mỗi bước người làm duyệt trước.
- **AI sai ở đâu:** Bước B1, README `users` của agy có 2 câu sai (ghi `overview` dùng `users`; ghi `googleId` có `select: false`). Đối chiếu code thấy sai, sửa sau 1 vòng.
- **Kết quả:** Commit `c064461` và `a72a0e4`. B4, C1–C3 do Claude viết thay agy.

## CI-04. Test lại sau refactor
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** "Xong C3 thì kiểm thử lần cuối rồi báo tui."

| | Trước | Sau |
|---|---:|---:|
| Tệp `.ts` trong module (không tính spec) | 309 | 175 |
| Use case của 7 module lớn | 87 handler | 8 service |
| Route | 84/84 | 84/84 |
| Unit | 1282 đạt, 1 bỏ qua | 1282 đạt |
| E2E | 103/103 | 103/103 |
| Integration | 193/196 | 193/196 |

Ba ca integration lỗi giống nhau trước và sau. Chèn thử 5 vi phạm kiến trúc, luật bắt được cả 5.

## CI-05. Test lại sau khi thêm API
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** Xem PD-05.

| | Trước | Sau |
|---|---:|---:|
| Unit | 1282/1282 | 1297/1297 |
| E2E | 103/103 | 111/111 |
| Integration | 193/196 | 195/198 |
| Hộp đen trên server thật | 39/39 | 39/39 |
| API khớp hợp đồng | 84/84 | 85/85 |

## CI-06. Tối ưu API biểu đồ
- **Ngày:** 26/11/2026, commit `ecb5816`
- **Vấn đề:** T-10 cho thấy `GET /datasets/:id/charts` đọc lại 50.000 dòng mỗi lần.
- **Cách sửa:** Đọc nhiều cột trong một lần quét, thêm LRU cache TTL 60 giây.
- **Kết quả trong commit (50 VU, 5 phút):** p95 toàn bộ 13,09 s → 350,24 ms; dataview 20,68 s → 382,93 ms; thông lượng 13,88 → 127,73 req/s.
