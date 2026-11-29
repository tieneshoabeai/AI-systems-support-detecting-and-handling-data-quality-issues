# FE – Code Improvement and Optimization

## CI-01. Chốt mốc baseline v4 an toàn trước khi refactor tháp 3D (Phase 0 chuẩn bị)

- **Ngày:** 2026-11-04
- **Quyết định:**
  - Trước khi refactor kiến trúc tháp trong `holographic-core.model.ts`, chốt phạm vi Phase 0→5 (không sửa bất kỳ file Core nào) và commit toàn bộ bề mặt v4 (`spool-core.ts`, test và các harness đo khoảng trống, độ sáng, che khuất, chụp ảnh) đang nằm trên working tree để có mốc khôi phục an toàn và tái lập được mọi số liệu trong change-log.
- **Kết quả:**
  - Commit `ca93b56` (7 file thay đổi, +1277 / -57 dòng) tạo mốc baseline sạch trước refactor.
  - Nghiệm thu tại commit này: 372/372 test pass (25 file), clearance harness tái lập 1/1 (`tower-15` face 1.2851, khoảng hở tĩnh nhỏ nhất 0.0608).
- **Commit hoặc tài liệu nguồn:** Commit `ca93b56`; `src/frontend/.agents/dataset-3d-core/change-log.md` (§7.5).

## CI-02. Viết test fingerprint và gate khoảng trống orbit–tower trước khi refactor (Phase 0 & Phase 1)

- **Ngày:** 2026-11-04
- **Quyết định:**
  - Vì các pha refactor 2–5 yêu cầu không đổi hình ảnh (image-neutral), xây dựng trước 2 lớp kiểm thử tự động trong `npm test` dùng chung spec giữa máy sinh baseline và file test:
    1. **Test fingerprint (`37d07b0`):** lượng tử hóa số thực đến `1e-6`, ghi 5 trạng thái (`init`, `update-7.3`, `reset-motion`, `detached`, `selected-18`), kiểm tra `matrixWorld`, hash geometry, `raycast` và object identity của 196 vật liệu (trong đó 5 vật liệu tháp dùng chung cho 18 mesh); kết hợp chụp 15 ảnh PNG chuẩn (`p0-images.sha256`) dưới `reducedMotion: reduce`.
    2. **Test khoảng trống orbit–tower (`4e655cf`):** đưa ràng buộc khoảng trống từ comment vào `support/orbit-clearance.ts` và `orbit-clearance.test.ts`, ghim toàn bộ 18 tháp và 6 bề mặt core qua cả vòng xoay với sai số 0; ghim sẵn ngoại lệ `tower-15` (`swept = -0.078476`) để chặn không cho tháp thứ hai chạm quỹ đạo.
- **Kết quả:**
  - Sau `37d07b0` (2 file, +284 dòng): `p0-baseline.ndjson` (320.404 byte) sinh 2 lần trùng sha256; 15 ảnh PNG giống nhau từng byte qua 2 lần chụp; mutation test sửa 1 `matrixWorld` và xóa 1 dòng làm 4/6 test đỏ; suite đạt 26 file / 378 test pass; không sửa dòng source đồ họa nào.
  - Sau `4e655cf` (2 file, +348 dòng): baseline 28 dòng (4.057 byte) sinh 2 lần trùng sha256; 4/4 test clearance pass, mutation test đổi nhãn ngoại lệ làm guard báo đỏ đúng; `tsc -b`, `eslint` và `npm run build` đều đạt; không sửa dòng source đồ họa nào.
  - Giới hạn đã ghi nhận: fingerprint vật liệu không ghi `roughness`, `metalness`, `clearcoat`, `clearcoatRoughness` nên cần kiểm chứng bù bằng 15 ảnh PNG; harness chụp ảnh ghi đè 2 file không tất định (`p0-motion-reference.png`, `p0-metrics.json`).
- **Commit hoặc tài liệu nguồn:** Commit `37d07b0`, `4e655cf`; `src/frontend/.agents/dataset-3d-core/change-log.md` (§7.6–§7.7).

## CI-03. Refactor tách module đường kỹ thuật, cấu hình, builder và vật liệu tháp rồi kiểm thử lại (Phase 2–5)

- **Ngày:** 2026-11-04
- **Quyết định:**
  - Thực hiện refactor từng bước và chạy lại đầy đủ lưới kiểm thử sau mỗi bước:
    1. **Phase 2 (`1c9d864`):** Di chuyển nguyên văn `CYAN`, `addTechnicalLine`, `addTechnicalRods` và 5 biến tạm sang `technical-lines.ts` (chỉ import `three`) để các module tháp dùng chung mà không tạo vòng phụ thuộc.
    2. **Phase 3–5 (`f2d7774`):** Hợp nhất 4 bảng cấu hình tháp rời rạc thành một file dữ liệu thuần `tower-config.ts` (bỏ `TOWER_HEIGHTS` ghi side-effect lúc import), tách các hàm dựng tháp sang `tower-architecture.ts`, tách điều phối vòng tháp sang `tower-ring.ts`, ghi 7 bất biến thứ tự `I1–I7` ngay trên factory, gom `TOWER_PALETTE` và `createTowerMaterials()`, đồng thời xóa config chết `TOWER_OPACITY`. Cắt code bằng script theo chỉ số dòng thay vì gõ lại thủ công.
- **Kết quả:**
  - Sau Phase 2 (`1c9d864`, 2 file, +63 / -60 dòng): 57 dòng chuyển đi khớp từng byte sau khi bỏ từ khóa `export`; fingerprint 6/6, clearance 4/4, `npm test` 27 file / 382 test pass; kiểm tra `shasum` đạt 15/15 PNG OK.
  - Sau Phase 3–5 (`f2d7774`, 4 file, +577 / -476 dòng): `holographic-core.model.ts` giảm từ 1414 xuống 965 dòng (-449 dòng, -32%); 11/12 khai báo chuyển đi khớp từng byte với bản gốc (khai báo còn lại chỉ đổi `seed` → `crowned` từ Phase 3). Trong Phase 4, script cắt nhầm 2 dòng khai báo biến (`upperMesh`, `runner`) đã bị `tsc -b` bắt 10 lỗi ngay lập tức và được khôi phục.
  - Kiểm thử lại toàn bộ trên cây cuối cùng: fingerprint 6/6 (196 vật liệu, `glass` giữ đúng 1 instance cho 18 tháp; thử mutation `tone.glass.clone()` tăng lên 213 vật liệu và làm 4 test đỏ), clearance 4/4, `npm test` 27 file / 382 test pass (70.58s), `tsc -b` 0 lỗi, `eslint src/graphics/holographic-core` 0 lỗi, build OK (4.75s), raster trình duyệt đạt 15/15 PNG OK ở 490 draw calls / 378.588 tam giác.
- **Commit hoặc tài liệu nguồn:** Commit `1c9d864`, `f2d7774`; `src/frontend/.agents/dataset-3d-core/change-log.md` (§7.9–§7.12).

## CI-04. Tối ưu dựng nền trời Nebula từ CPU sang GPU

- **Ngày:** 2026-11-06
- **Quyết định:**
  - Loại bỏ việc tính nhiễu nền trời 2048×1024 trên CPU khi mount (gây chặn main thread hàng chục mili-giây và tạo các vệt gắt giống cực quang).
  - Chuyển sang dùng fragment shader vẽ một lần vào render target half-float 1024×512 trên GPU rồi chuyển thành cubemap cho `scene.background`; trộn bảng màu ở không gian sRGB trước khi nâng sang linear để giữ màu xanh navy đậm và giảm kích thước texture phát sáng sàn xuống 256.
- **Kết quả:**
  - Commit `143bfe8` (3 file thay đổi, +438 / -291 dòng). Chi phí dựng nền trời giảm xuống khoảng 1 ms trên GPU và 0 ms trên main thread, vẫn giữ `scene.background` bám theo camera.
- **Commit hoặc tài liệu nguồn:** Commit `143bfe8`.

## CI-05. Thiết lập đo coverage và mở rộng unit/integration test cho FE (Batch 3)

- **Ngày:** 2026-11-17
- **AI đề xuất:** Sau khi đo baseline coverage, đề xuất thứ tự ưu tiên: (1) phân loại 9 lỗi 3D trước khi đổi baseline, (2) bổ sung test cho các nhánh logic ứng dụng còn thiếu (`preview-mock.service.ts`, `project-wizard.tsx`, `preview-presentation.ts`, `use-preview-session.ts`, `session-coordinator.ts`, `project-members-dialog.tsx`), (3) xây dựng kịch bản browser/WebGL cho các renderer đang có line coverage 0% thay vì mock toàn bộ renderer để làm đẹp số liệu.
- **Quyết định:**
  - Cài `@vitest/coverage-v8@5.0.5` khớp Vitest 5.0.5, thêm script `yarn test:coverage` đo đầy đủ 367 file TS/TSX trong `src/` mà không loại trừ file; chưa bật coverage thresholds.
  - Bổ sung 8 file test mới (59 ca) kiểm tra các nhánh lỗi của preview/wizard/members/session và các hàm thuần hình học/profiler 3D; không sửa source sản phẩm hay baseline đồ họa.
- **Kết quả:**
  - Coverage toàn frontend tăng trên cùng mẫu số: Statements 67.91% → 69.78% (+1.87 điểm %, +221 statements), Branches 61.37% → 63.10% (+1.73 điểm %, +99 branches), Functions 67.49% → 69.61% (+2.12 điểm %, +51 functions), Lines 69.09% → 70.83% (+1.74 điểm %, +175 lines).
  - Cả 8 file / 59 ca mới đều pass, nâng tổng lên 71 file (67 pass / 4 fail), 864 ca (855 pass / 9 fail trùng hoàn toàn baseline cũ). `tsc -b`, ESLint 8 file test mới và `git diff --check` đều pass.
  - Giới hạn: chưa đạt mục tiêu tổng 90/85/90/90; test hình học và uniform không chứng minh shader biên dịch đúng hay hiệu năng GPU; chưa chạy E2E hoặc build production trong batch này.
- **Commit hoặc tài liệu nguồn:** `src/frontend/.agents/testing-coverage/report.md`, `src/frontend/.agents/testing-coverage/expanded-report.md`.
