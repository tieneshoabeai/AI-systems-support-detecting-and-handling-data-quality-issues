# AI: đo và chọn mô hình

## AI-01. Đo mô hình cục bộ (Code Improvement and Optimization)
- **Ngày / phiên:** 26/11/2026, `39b17e91`
- **Prompt:** "Tui thấy gần xong benchmark mô hình AI rồi, bạn giúp mình thêm vào; nếu thiếu thì đợi xong rồi thêm vào slide."
- **Nguồn kết quả:** Commit `febfddb` và [báo cáo test](../../../test-reports/test-pyramid-report-2026-11-26.md).

| Mô hình | F1 micro | JSON hợp lệ | Ảo giác | p95 |
|---|---:|---:|---:|---:|
| qwen3:14b | 0,875 | 100% | 15,4% | 216 s |
| llama3.1:8b | 0,800 | 85% | 54,3% | 101 s |
| qwen3:8b | 0,435 | 80% | 0,0% | 106 s |
| mistral:7b | 0,235 | 100% | 30,8% | 202 s |

- `gemma3:12b` bị loại vì 0/20 lượt thành công.

## AI-02. Lỗi khi đo (Error Correction and Debugging)
- **Ngày:** 26/11/2026, commit `a4a97ab` và `febfddb`
- **Lỗi và cách sửa:** Ollama mới đổi tên tiến trình thành `llama-server` nên RAM đo bằng 0, đã khớp thêm tên này; mô hình bị nạp lại giữa chừng gây HTTP 500, đã nạp trước vào RAM.
