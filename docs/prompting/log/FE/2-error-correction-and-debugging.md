# FE – Error Correction and Debugging

## DB-01. Sửa lỗi phân loại phản hồi `me` và kiểm soát generation/invalidation trong Auth & IndexedDB

- **Ngày:** 2026-10-28
- **Quyết định:**
  - Khi self-review batch repository IndexedDB và batch session coordinator, phát hiện 2 lỗi tiềm ẩn: (1) thứ tự phân loại lỗi `me` có thể biến phản hồi HTTP từ chối (401/403/404) thành flow gia hạn nếu token vừa hết hạn trong lúc chờ response; (2) lớp IndexedDB cần giữ subscription invalidation đến khi transaction hoàn tất, kiểm tra gate cả trước và sau commit/return, kiểm tra cả `generation` (không chỉ `accountId`) và từ chối giá trị expiry không hữu hạn.
  - Chốt sửa đúng thứ tự phân loại lỗi (401/403/404 hoặc tài khoản blocked/lệch danh tính luôn kết thúc phiên; chỉ lỗi mạng/timeout/5xx mới xét `local-limited` hoặc flow gia hạn), viết thêm regression test và sửa kiểu mock/tham số thừa thay vì nới cấu hình lint hay TypeScript.
- **Kết quả:**
  - Batch repository đạt 179/179 test pass (6 file); batch coordinator đạt 220/220 test pass (7 file), bao gồm regression test cho lỗi từ chối tại thời điểm hết hạn và hủy transaction IndexedDB khi logout; `yarn lint` và `yarn build` đều đạt.
  - Giới hạn: kiểm chứng trên adapter mô phỏng và `fake-indexeddb`, chưa thử với backend và trình duyệt thật.
- **Commit hoặc tài liệu nguồn:** `src/frontend/.agents/auth-session/implementation-plan.md` (§12.7, §13.3).

## DB-02. Điều tra và khắc phục lỗi timeout ngẫu nhiên (flake) khi chạy `npm test`

- **Ngày:** 2026-11-03 – 2026-11-04
- **Quyết định:**
  - Triệu chứng: khi chạy toàn bộ suite, một test không liên quan đổi nạn nhân luân phiên (`local-csv-viewer`, `auth-flow`, `holographic-towers`, `issue-constellation`, `resource-map`) bị `Error: Test timed out in 5000ms`, nhưng chạy lẻ lại pass (1.93s). Đối chứng khi gỡ file test mới vẫn đỏ 3/3 lần, xác định là lỗi nền do 27 môi trường jsdom tranh CPU trên máy 4 nhân / 8 GB RAM (swap đã dùng 10.995/12.288 MB).
  - Đo thử 4 phương án trên cùng máy:
    - Chạy song song mặc định: 5 / 1 / 6 lần timeout (77.62–95.88s).
    - Tăng `--testTimeout=20000`: loại vì chỉ che giấu triệu chứng.
    - `isolate: false`: tệ hơn, tăng lên 6 / 7 / 4 lần timeout (12 → 17 lỗi).
    - `maxThreads: 2`: vẫn lỗi 1 / 1 / 3 lần.
    - `fileParallelism: false`: 0 lỗi trong cả 6 lần chạy liên tiếp ở timeout mặc định 5s.
  - Chọn cấu hình `fileParallelism: false` trong `vitest.config.ts` để giữ kết quả tất định và vẫn đảm bảo cách ly môi trường giữa các file. Ngày 2026-11-04 đính chính lại comment (`fdc5ca0`), bỏ nhận định "chậm thêm ~80s" vì đo lại khi máy ít tải cho kết quả 47.25s–81.23s (trùng dải chạy song song).
- **Kết quả:**
  - `npm test` chạy ổn định 27 file / 382 test pass trong 6/6 lần liên tiếp ở timeout 5s; `tsc -b` 0 lỗi; không thay đổi source đồ họa.
  - Giới hạn: chưa đo so sánh A/B trên máy nhàn để chốt chênh lệch thời gian; việc tạo 27 môi trường jsdom vẫn chiếm 57–59% tổng thời gian chạy và chưa thử phương án `pool: 'vmThreads'`.
- **Commit hoặc tài liệu nguồn:** Commit `b9aa576`, `fdc5ca0`; `src/frontend/.agents/dataset-3d-core/change-log.md` (§7.8).

## DB-03. Phát hiện va chạm khi xoay giữa quỹ đạo (orbit) và `tower-15`

- **Ngày:** 2026-11-04
- **Quyết định:**
  - Phép đo cũ P31 chỉ kiểm tra ở tư thế đứng yên (`orbitGroup.rotation.y = 0`, khoảng hở 0.0608) nên bỏ sót va chạm khi quỹ đạo xoay quanh trục Y.
  - Mở rộng phép đo qua 2 bước:
    1. Đo khoảng cách tới vỏ trụ quét qua toàn bộ vòng xoay (`b1083f7`, đối chiếu với sweep 512 bước, sai lệch 0.0006): phát hiện ring 4 xuyên vào Box3 của `tower-15` (bead xuyên 0.0785, ống kính xuyên 0.0349), 17 tháp còn lại đều thoáng.
    2. Do Box3 bao cả cạnh vát và cột góc, tiếp tục chiếu tam giác hình học thật lên mặt phẳng kinh tuyến (`e044743`): xác nhận bead thực sự ăn sâu 0.0550 vào khối kính của `tower-15` (Box3 phóng đại thêm 0.0235), còn ống kính cũng chạm bề mặt.
  - Chốt quyết định D7: ghi nhận lỗi nhưng tạm gác chưa sửa ngay vì mọi hướng sửa đều làm đổi hình ảnh, vượt ngoài phạm vi refactor không đổi ảnh; ghim `tower-15` là ngoại lệ âm có chủ đích trong test khoảng trống để không có tháp thứ hai chạm quỹ đạo.
- **Kết quả:**
  - Ghi nhận đầy đủ bằng chứng hình học mà không sửa dòng source đồ họa nào (md5 các file core/config/model giữ nguyên); suite giữ 25 file / 372 test pass, harness 1/1 tái lập, `tsc` và `eslint` sạch.
  - Giới hạn: phép chiếu điểm bán kính 0 chưa đo được độ sâu xuyên của ống kính; lỗi va chạm `tower-15` vẫn còn tồn tại cho tới khi thay đổi thiết kế 3D ở đợt sau.
- **Commit hoặc tài liệu nguồn:** Commit `b1083f7`, `e044743`; `src/frontend/.agents/dataset-3d-core/change-log.md` (§7.5, §7.7).

## DB-04. Chẩn đoán và đồng bộ 9 ca test 3D bị lỗi sau khi đổi thiết kế tháp và vật liệu kính (Batch 4)

- **Ngày:** 2026-11-17
- **Quyết định:**
  - Trong lần chạy toàn bộ suite (864 ca), có 9 ca fail cố định ở 4 file: `holographic-towers.test.ts` (1 ca), `model-fingerprint.test.ts` (5 ca), `orbit-clearance.test.ts` (1 ca) và `spool-core.test.ts` (2 ca).
  - Phân tích nguyên nhân: commit `714bfa8` đã đổi kiến trúc mặt tháp từ `tower-floor-frame`/corner posts sang `tower-ledger-edges`, làm thay đổi bounding box của 8 tháp và danh sách node/vật liệu, đồng thời vật liệu kính/backdrop đã đổi so với tài liệu cũ nhưng test và fixture baseline chưa cập nhật theo.
  - Chốt giữ thiết kế kính/backdrop hiện tại (kính ngoài `#bcc2c0`, opacity 0.2, roughness 0.1, lightMapIntensity 0.3; backdrop inset 0.001) và cấu trúc tháp mới; chỉ sửa 4 file test và cập nhật 2 fixture (`p0-baseline.ndjson`, `p1-orbit-clearance.ndjson`), không skip test và không sửa source sản phẩm.
- **Kết quả:**
  - 4 file liên quan từ 29 pass / 9 fail trở thành pass toàn bộ; chạy lại toàn bộ frontend đạt 71/71 file, 864/864 ca pass (0 fail, 0 skipped) trong khoảng 125.28s. `tsc -b`, scoped ESLint 4 file test và `git diff --check` đều pass.
  - Số liệu baseline mới: fingerprint giảm từ 287.244 xuống 268.628 byte; cả 14 khoảng hở tháp đều dương, giá trị nhỏ nhất là 0.115086 tại `tower-01` (trước đó 0.127814).
  - Giới hạn: chỉ xác nhận structural baseline, chưa chụp ảnh hay kiểm tra biên dịch shader trên trình duyệt; harness clearance vẫn chưa đo tường kính ngoài (vẫn còn giao cắt tường kính ngoài với rings 1–3 đã ghi nhận trước đó).
- **Commit hoặc tài liệu nguồn:** `src/frontend/.agents/testing-coverage/report.md`, `src/frontend/.agents/testing-coverage/batch4-report.md`.
