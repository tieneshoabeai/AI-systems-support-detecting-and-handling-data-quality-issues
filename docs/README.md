# Tài liệu dự án

| Thư mục | Nội dung |
|---|---|
| [`adr/`](./adr/) | Quyết định kiến trúc (`ADR-0002`, `ADR-0003`). |
| [`api/`](./api/) | Tài liệu luồng đăng nhập (`login_workflow.md`). |
| [`archive/`](./archive/) | Tài liệu cũ (`plan/`, `report/`, `modules/`, `restructures/`), chỉ giữ để tra lịch sử. |
| [`frontend/`](./frontend/) | Báo cáo đánh giá chất lượng và kế hoạch cải tiến frontend. |
| [`frontend-handover/`](./frontend-handover/) | Tài liệu bàn giao hợp đồng API, biến môi trường, realtime và thay đổi tương thích cho nhóm frontend. |
| [`guides/`](./guides/) | Hướng dẫn cài đặt và vận hành Cloudflare Zero Trust Tunnel (`cloudflare_tunnel_setup.md`). |
| [`modules/`](./modules/) | Kế hoạch thiết kế của 8 module nghiệp vụ (`analysis`, `auth`, `data_view`, `datasets`, `feedback`, `projects`, `users`, `workspaces`). |
| [`prompt/`](./prompt/) | Kịch bản thuyết trình, slide trình chiếu và tài liệu mô tả các luồng hệ thống/API. |
| [`prompting/`](./prompting/) | Nhật ký sử dụng AI (`log/`) cho backend, frontend, kiểm thử và đo chọn mô hình AI. |
| [`refactor/`](./refactor/) | Kịch bản, lộ trình theo pha (`P0`–`P7`), checklist và ràng buộc đợt tái cấu trúc Modular Monolith lai (`ADR-0002`). |
| [`report/`](./report/) | Báo cáo kiến trúc module & API, thiết kế schema MongoDB, công nghệ kỹ thuật và nghiệm thu UI/UX 2D. |
| [`restructures/`](./restructures/) | Bộ kế hoạch và đặc tả tái cấu trúc backend: tính năng, nghiệp vụ, phân quyền, hợp đồng API, schema, worker, logic AI và kiểm thử. |
| [`test-reports/`](./test-reports/) | Báo cáo tháp kiểm thử và kết quả benchmark 5 mô hình AI cục bộ (`M1`–`M5`). |

## Bản chuẩn đang dùng

- **Hợp đồng API:** bản dùng để kiểm tự động là [`restructures/7_api_contracts_v8.md`](./restructures/7_api_contracts_v8.md) (85 route); bản [`restructures/7_api_contracts_v16.md`](./restructures/7_api_contracts_v16.md) có thêm các mục mới hơn và chưa gộp.
- **Bộ tài liệu `restructures/`:** các tài liệu khác trong [`restructures/`](./restructures/) chỉ giữ bản mới nhất; các phiên bản cũ lưu ở [`archive/restructures/`](./archive/restructures/).
- **Kiến trúc hiện hành:** áp dụng theo [`adr/0003-all-simple-modular-monolith.md`](./adr/0003-all-simple-modular-monolith.md) (Modular Monolith, toàn bộ 13 module có cấu trúc phẳng).
