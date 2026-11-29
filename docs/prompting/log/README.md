# Prompting log

Nhật ký dùng AI khi làm dự án, chia theo ba nhóm: **Program Development**, **Error Correction and Debugging**, **Code Improvement and Optimization**.

| Thư mục | Nội dung |
|---|---|
| [BE](BE/) | Backend, đủ ba nhóm |
| [FE](FE/) | Frontend, đủ ba nhóm |
| [test](test/) | Kiểm thử BE và FE, đủ ba nhóm |
| [ai](ai/) | Đo và chọn mô hình AI |

## Quy trình

| Bước | BE | FE |
|---|---|---|
| 1. Ý tưởng | [PD-01, PD-02](BE/1-program-development.md) | [PD-01, PD-03](FE/1-program-development.md) (đặc tả trước khi code) |
| 2. Triển khai | [PD-03 đến PD-05](BE/1-program-development.md) | [PD-01 đến PD-04](FE/1-program-development.md) |
| 3. Test | [T-01, T-02](test/1-program-development.md), [T-05, T-06](test/2-error-correction-and-debugging.md), [T-10](test/3-code-improvement-and-optimization.md) | [CI-01, CI-02](FE/3-code-improvement-and-optimization.md) |
| 4. Refactor | [CI-01 đến CI-03](BE/3-code-improvement-and-optimization.md) | [CI-03](FE/3-code-improvement-and-optimization.md) |
| 5. Test lại | [CI-04, CI-05](BE/3-code-improvement-and-optimization.md), [T-11 đến T-13](test/3-code-improvement-and-optimization.md) | [CI-03, phần kiểm thử lại](FE/3-code-improvement-and-optimization.md), [T-08, T-09](test/2-error-correction-and-debugging.md) |

Bảng xếp theo quy trình, không theo thứ tự thời gian. Ngày ghi ở từng mục.
