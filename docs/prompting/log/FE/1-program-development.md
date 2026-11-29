# FE – Program Development

## PD-01. Đặc tả và triển khai luồng đăng nhập, điều phối phiên (Auth Session)

- **Ngày:** 2026-10-28
- **Prompt:**
  > Ngữ cảnh: React 19.3.1, TypeScript 6.0.3, Vite 8, Yarn 1.22.22; đọc rules, handoff, brand và plan; không đọc/in `.env`.
  > Nhiệm vụ: Sau khi batch source được duyệt, triển khai session coordinator độc lập React, AuthProvider/context/hook, private API gate, QueryClient, router/guard, dialog gia hạn, login UI và shell tối thiểu; không tạo nghiệp vụ workspace, register, SSO, 3D hoặc backend; IndexedDB chỉ trong phạm vi file upload + metadata.
  > Ràng buộc: Login không gọi `me`, reload/refresh gọi `me` đúng account và `active`; `me` 403/404/malformed kết thúc phiên; hết hạn tại `now >= exp`; kiểm tra health trước consent, consent trước một lượt refresh duy nhất mỗi tab; giữ refresh token cũ; kiểm tra generation/account/expiry trước mọi commit; không đưa credential vào context/log/query; storage lỗi không giả thành công; dialog có nút Tiếp tục phiên/Hủy, Escape khi chờ = Hủy, backdrop không đóng, đang pending khóa nút và Escape; không thêm dependency ngoài duyệt.
  > Tiêu chí: Đạt A01–A40 liên quan batch; chạy Yarn test/lint/build và diff check; tách kết quả mock/jsdom với browser/API thật.
- **AI đề xuất:** Thiết kế một session coordinator độc lập React với các port inject được (storage, auth, users, health, clock), ghép theo chuỗi `QueryClientProvider → AuthProvider → BrowserRouter → routes`; quản lý 9 trạng thái phiên (`bootstrapping`, `anonymous`, `signing-in`, `authenticated`, `local-limited`, `checking-health`, `awaiting-consent`, `refreshing`, `signing-out`); dùng `generation` cho từng lượt login/logout/refresh để loại bỏ response cũ; đề xuất bộ mã nguồn cho coordinator, runtime, provider và giao diện login/dialog.
- **Quyết định:**
  - Chốt phương án 2: sau login dùng luôn user từ response login (không gọi thêm `me`); sau reload và refresh phải gọi `me`, đúng account và `status: active` mới mở nghiệp vụ online.
  - Hết hạn tại `now >= exp * 1000` (không có grace period). Khi hết hạn thì chặn nghiệp vụ, kiểm tra public health với timeout 5 giây, MongoDB kết nối mới mở dialog hỏi consent; chỉ đăng nhập khi chưa có phiên.
  - Giữ logo có sẵn và font Plus Jakarta Sans; dùng biến thể màu tối hơn cho nút hành động để đảm bảo độ tương phản chữ trắng.
  - Do backend đang lỗi/chưa kết nối được, tạm hoãn nghiệm thu end-to-end với backend thật, giữ nguyên code Auth và guard của `/workspaces`.
- **Kết quả:**
  - Hoàn thành 2 batch: batch coordinator + runtime (7 file, 220/220 test pass) và batch AuthProvider, timer/focus, router/guard, login UI, dialog và shell (8 file, 238/238 test pass, tăng 18 ca mới); `yarn lint` và `yarn build` đều đạt.
  - Độ tương phản token sRGB đo được: trắng/action `#007A57` = 5.36:1, muted/canvas = 5.67:1, danger ink/surface = 6.79:1, input border/canvas = 3.39:1.
  - Giới hạn: kết quả test chạy trên mock API adapter, jsdom và `fake-indexeddb`; mới mở UI local trên trình duyệt kiểm tra bố cục màn hình hẹp, logo/font tiếng Việt và validation khi submit rỗng, chưa thử login/refresh/logout với backend thật, chưa có generic private feature API gate hoặc đồng bộ phiên đa tab.
- **Commit hoặc tài liệu nguồn:** Commit `540f2b1` (53 file thay đổi, +3336 / -62 dòng); `src/frontend/.agents/auth-session/implementation-plan.md`.

## PD-02. Mở rộng lưu bản nháp tệp upload theo tài khoản bằng IndexedDB

- **Ngày:** 2026-10-28
- **Prompt:**
  > Triển khai đúng repository, schema và giới hạn dung lượng (cap) ở mục 12; không thêm backend, upload transport, auto replay và không lưu token. Viết test D01–D14 với `fake-indexeddb`, kiểm tra race bằng deferred promise và hai kết nối DB. Báo cáo rõ mock IndexedDB khác browser thực và không tuyên bố đã tích hợp đồng bộ server khi chưa có consumer.
- **Quyết định:**
  - Đưa tính năng lưu bản nháp file upload + metadata theo tài khoản vào phạm vi với DB `data-quality.upload-drafts.v1` (2 bảng `drafts` và `files` tách Blob khỏi metadata).
  - Áp dụng giới hạn dung lượng ở mức ứng dụng: mỗi file không rỗng và `<= 50 MiB`, tổng Blob mỗi tài khoản `<= 200 MiB`, tổng Blob toàn ứng dụng `<= 500 MiB`.
  - Khi backend xác nhận upload thành công phải ghi trạng thái `uploaded` bền vững trước rồi mới xóa Blob + metadata; khi logout giữ lại bản nháp chưa đồng bộ nhưng chặn truy cập từ tài khoản khác.
  - Duyệt cài dev dependency `fake-indexeddb@6.2.6` bằng Yarn, giữ nguyên `package-lock.json`.
- **Kết quả:**
  - Tạo xong config, types, Dexie database, repository và 18 test IndexedDB mới; `yarn test` đạt 179/179 pass (6 file: 161 ca cũ + 18 ca mới); `yarn lint` và `yarn build` đạt.
  - Nối `DraftAccessPort` với session coordinator để tự động kiểm tra hạn token và hủy transaction đang chạy nếu logout hoặc đổi generation.
  - Giới hạn: kiểm chứng bằng `fake-indexeddb` và Node `File` (không phải IndexedDB và quota thật của trình duyệt); chưa có giao diện upload, upload transport hay xác nhận ACK thật từ backend.
- **Commit hoặc tài liệu nguồn:** Commit `540f2b1`; `src/frontend/.agents/auth-session/implementation-plan.md` (mục 12).

## PD-03. Đặc tả cụm Holographic và tích hợp Canvas Dataset 3D vào React

- **Ngày:** 2026-11-01
- **Prompt:**
  > Ngữ cảnh: React 19.3.1, TypeScript 6.0.3, Vite 8, React Router 8.5, Three 0.186, React Three Fiber 9.8; route mục tiêu `/workspaces/3d-dataset`; chỉ chuyển holographic core đã duyệt vào React, chưa trực quan hóa record hay kết quả AI.
  > Nhiệm vụ: Tạo protected route `/workspaces/3d-dataset` và Dataset 3D view canvas-first bằng React Three Fiber, đưa mã runtime vào `src/graphics/`.
  > Ràng buộc: Không import mã production từ `.agents/`; không thêm dependency, sidebar, inspector, DataGlyph, point cloud, `Complex` hay dịch vụ/API giả; canvas responsive, có fallback WebGL, tôn trọng `prefers-reduced-motion` và cleanup khi unmount; không set React state trong mỗi frame; port factory và look-dev nguồn sang `src/graphics/`, giữ đúng component ID, transform, 6 material role, `base-intermediate` và tốc độ animation.
  > Tiêu chí: Đạt C01–C10 trong phạm vi tự động hóa; tách riêng browser evidence với static validation; không coi build pass là bằng chứng visual fidelity hoặc FPS.
- **AI đề xuất:** Trong giai đoạn đặc tả và thiết kế, đề xuất tách wrapper với lõi (`core-body`), dùng nhánh `textureless` cho các mặt màu đồng nhất kết hợp đường hình học riêng, dựng preview blockout tĩnh trước khi ghép vào màn hình thật, và tổ chức mã runtime trong `src/graphics/holographic-core/` (tách model, look-dev, motion, scene).
- **Quyết định:**
  - Chọn bố cục canvas-first cho `/workspaces/3d-dataset`, port trực tiếp factory hình học từ `reference-v2` (gồm `base-intermediate` inner 2.15, outer 2.70, Y `[0.46, 0.66]`, orbit gap 0.10; 6 material role; 9 mức opacity của tháp; tốc độ quay orbit 21s, mid collar 15s, base deck 32s, core-cap 24s, runner 6s).
  - Tạm thời bỏ qua `ProtectedRoute` tại route này chỉ để phục vụ review visual (ghi chú bắt buộc khôi phục trước khi phát hành).
  - Thực hiện pipeline cải thiện visual A–F theo từng nhóm thay đổi: framing, phân cấp vật liệu, tách tầng lõi, phân cấp ánh sáng, chi tiết tháp và bloom.
- **Kết quả:**
  - Triển khai xong route, view, factory model, look-dev, fallback WebGL và reduced motion. Full test suite đạt 306 test pass (18 file), gồm 2 unit test mới cho view; typecheck, targeted lint và build pass (Vite cảnh báo chunk 3D lớn).
  - Quan sát trực tiếp trên trình duyệt ngày 2026-11-01: canvas render được, không có console error (chỉ có warning deprecation `THREE.Clock`).
  - Giới hạn: chưa lưu đủ bộ screenshot đa góc và chưa qua review cuối của người dùng nên các pass A–F chưa được đánh dấu hoàn tất fidelity; lint toàn repo vẫn còn lỗi ở các file scratch ngoài source sản phẩm.
- **Commit hoặc tài liệu nguồn:** `src/frontend/.agents/holographic-core/dataset-3d-canvas-implementation.md`, `src/frontend/.agents/holographic-core/spec-review.md`.

## PD-04. Phát triển không gian Dataset 3D v3 (Issue Constellation) và mốc lõi v4 (Spool Reactor)

- **Ngày:** 2026-11-02 – 2026-11-03
- **Quyết định:**
  - Hạ độ chói lõi 3D, bổ sung cấu trúc Issue Constellation (3 làn hạt màu cam dẫn về khối Detection, vòng lặp 30 hạt sạch, 18 bead, 3 dải nhân và 4 khối neon module) cùng bảng chú giải `BẢN ĐỒ MODULE` ghi rõ đây là minh họa khái niệm, chưa nối dữ liệu thật.
  - Tiếp tục nâng cấp lõi sang v4 (`spool-core.ts`) và lưu lại ảnh/số đo baseline để làm chuẩn đối chiếu cho giai đoạn kiểm thử và refactor tiếp theo.
- **Kết quả:**
  - Commit `1c71e16` đưa vào route `/workspaces/3d-dataset`, model v3, legend, script chụp ảnh và unit test (25 file thay đổi, +12716 / -1 dòng).
  - Số đo v3: vùng thân lõi giảm mean luminance từ 125.7 xuống 107.2, P95 từ 238.8 xuống 211.7, tỷ lệ clip từ 0.97% xuống 0.25%; reduced motion sai khác 0.000%; 32/32 test dataset-3d pass; console không có lỗi.
  - Giới hạn: chỉ số proxy amber crop đạt 583 px (thấp hơn ngưỡng kế hoạch 800 px do làn mảnh), hue lõi lệch khoảng 7° so với dải mục tiêu 185–200°, số draw call/tam giác ở v3 chưa đo trực tiếp qua `renderer.info`, route vẫn tạm bỏ qua xác thực và chưa đóng gate `img2threejs`.
- **Commit hoặc tài liệu nguồn:** Commit `1c71e16`; `src/frontend/.agents/dataset-3d-core/change-log.md` (§0–§2.1, §7).
