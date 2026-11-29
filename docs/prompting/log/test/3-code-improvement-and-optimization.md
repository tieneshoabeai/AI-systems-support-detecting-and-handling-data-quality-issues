# Test – Code Improvement and Optimization

## T-10. Đo hiệu năng bằng k6 (BE)
- **Ngày / phiên:** 25/11/2026, `baf5f963`
- **Prompt:** "Chạy hết 5 script k6 đi."

| Script | Tải | Kết quả p95 | Đạt |
|---|---|---|---|
| smoke | 5 VU, 30 s | health 4,7 ms; login 8,0 ms; records 29,5 ms | Có |
| analysis-latency | 1 VU × 5 lần, 50.000 dòng | 1,60 s (ngưỡng 8 s) | Có |
| full-journey | 3 VU, 1 phút | dataview 2,63 s | Không |
| load | tới 50 VU, 5 phút | dataview 25,3 s | Không |
| stress | 80 VU, 2 phút | records 816 ms | Có điều kiện |

- **AI phân tích:** `GET /datasets/:id/charts` mất khoảng 1,7 s mỗi request vì đọc lại 50.000 dòng; Node chạy một luồng nên request khác phải chờ. Ở stress, 92,5% phản hồi là 429, nên p95 chủ yếu đo tốc độ từ chối.
- **Kết quả:** Là căn cứ cho phần tối ưu ở [CI-06](../BE/3-code-improvement-and-optimization.md).

## T-11. Đo lại sau khi tối ưu (BE)
- **Ngày:** 26/11/2026, commit `ecb5816`

| 50 VU, 5 phút, 50.000 dòng | Trước | Sau |
|---|---:|---:|
| p95 toàn bộ | 13,09 s | 350,24 ms |
| p95 dataview | 20,68 s | 382,93 ms |
| Thông lượng | 13,88 req/s | 127,73 req/s |
| Tổng request | 4.207 | 38.320 |
| Ngưỡng k6 | Không đạt | Đạt |

Cột "Trước" lấy từ lần đo A/B của commit này nên khác số ở T-10.

## T-12. Kiểm lại sau khi làm phẳng 13 module (BE)
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** "Xong C3 thì kiểm thử lần cuối rồi báo tui."
- **Cách kiểm:** Chạy unit, E2E, integration; so metadata từng route; chèn thử vi phạm kiến trúc.
- **Kết quả:** Unit 1282 đạt, E2E 103/103, integration 193/196, route 84/84. Năm vi phạm chèn thử đều bị bắt. Bảng đầy đủ ở [CI-04](../BE/3-code-improvement-and-optimization.md).

## T-13. So hai server thật (BE)
- **Ngày / phiên:** 29/11/2026, `316d93dc`
- **Prompt:** Xem T-03.
- **Cách kiểm:** Chạy song song bản trước khi làm phẳng (`bbae93e`) và bản mới, gọi khoảng 240 request với ba vai: chưa đăng nhập, người ngoài, chủ project.
- **Kết quả:** Chỉ khác API mới và hai trường `jobId`, `pollUrl`. `e2e-live` đạt 39/39 trên cả hai bản.
- **Giới hạn:** Lệnh xóa chỉ thử với người không có quyền; chưa chạy Google OAuth thật.

## T-14. Mở rộng coverage (FE)
- **Ngày:** 17/11/2026
- **Quyết định:** Đo đủ 367 file, không loại file khó; thêm 8 file test, 59 ca.

| Chỉ số | Trước | Sau |
|---|---:|---:|
| Statements | 67,91% | 69,78% |
| Branches | 61,37% | 63,10% |
| Functions | 67,49% | 69,61% |
| Lines | 69,09% | 70,83% |

- **Giới hạn:** Chưa đạt mục tiêu 90/85/90/90. Chín ca 3D còn lỗi lúc đó được xử lý ở T-09.
- **Nguồn:** `src/frontend/.agents/testing-coverage/report.md`, `expanded-report.md`
