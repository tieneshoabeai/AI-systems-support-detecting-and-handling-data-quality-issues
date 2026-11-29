# BE – Program Development

## PD-01. Rà module và tính năng (ý tưởng)
- **Ngày / phiên:** 01/11/2026, `ade251d4`
- **Prompt:** "Hãy đọc hết các file .md, tạo file claude.md rồi liệt kê 10 module chính và các feature của từng module. Tui muốn thêm module mới từ hình ảnh UI/UX trong Drive. Mục tiêu là tìm ra feature mới và lập thành báo cáo .md."
- **AI trả lời:** Liệt kê 10 module lúc đó và đề xuất 9 module mới. AI nói rõ module mới chỉ là đề xuất và chưa đối chiếu với code.
- **Kết quả:** Có `CLAUDE.md` và báo cáo UI/UX. Một số module ban đầu (`lineage`, `versions`, `clean-rules`, `exports`) không có trong 13 module cuối cùng.

## PD-02. Hiểu kiến trúc đang dùng (ý tưởng)
- **Ngày / phiên:** 15/11/2026, `965df256`
- **Prompt:** "Mình đang theo kiến trúc gì vậy, layer hay module?" và "Phần shared là gì?"
- **AI trả lời:** Ngoài là Modular Monolith, trong module lúc đó chia layer kiểu Clean/Hexagonal. `shared` chứa hạ tầng dùng chung, không chứa nghiệp vụ.
- **Kết quả:** Là hiểu biết ban đầu, trước khi đổi cấu trúc ở CI-01.

## PD-03. Đóng gói backend bằng Docker (triển khai)
- **Ngày / phiên:** 25/11/2026, `baf5f963`
- **Prompt:** "Ok làm Dockerfile + compose trước đi."
- **AI trả lời:** Tạo Dockerfile nhiều bước và compose gồm app, MongoDB replica set, Redis, Ollama tùy chọn; không sửa `src/`.
- **Kết quả:** Cả stack healthy, chạy thử từ đăng ký đến tải PDF đều đúng mã HTTP. Trên nhánh hiện tại: commit `48cf984`.

## PD-04. Monitoring (triển khai)
- **Ngày / phiên:** 25/11/2026, `baf5f963`
- **Prompt:** "Ok làm tiếp monitoring Prometheus Grafana đi."
- **AI trả lời:** Tạo stack Prometheus, Grafana, node_exporter và script chạy k6 bằng Docker.
- **Kết quả:** Chạy được vòng seed → k6 → Prometheus → Grafana. Trên nhánh hiện tại: commit `184e185`.

## PD-05. API xem chi tiết lỗi (triển khai)
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** "Hãy kiểm thử và rà soát lại tất cả API trước khi sửa và sau khi sửa. Tui thấy API xem chi tiết lỗi bị mất rồi, fix đi."
- **AI trả lời:** API không mất vì làm phẳng; nó mới có ở nhánh FE (`ThuongFEAI`, `TaiUpdate`). AI chuyển sang cấu trúc phẳng: `GET /analyses/:analysisRunId/evidence-samples`.
- **Kết quả:** Commit `30badaa`. Số liệu test ở CI-05.
