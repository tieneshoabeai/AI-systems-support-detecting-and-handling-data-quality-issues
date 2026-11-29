# `test/helpers/` — 6 file dùng chung (không phải test)

| File | Để làm gì thật (đọc dòng comment đầu file) | Ai dùng |
|---|---|---|
| `module-handlers.ts` | Map tên method → class service tương ứng, gom theo module (`analysisHandlers`, `authHandlers`…). Nhiều key cùng trỏ một service vì handler cũ đã gộp (ADR-0003) | Mọi `*.spec.ts` dùng `createHandlerProxy` |
| `handler-proxy.ts` | `ProxyOf<T>` + `createHandlerProxy()`: mỗi key gọi `service.<method>(...)` | Unit test nghiệp vụ |
| `make-service.ts` | `makeService(cls, deps)` dựng service chỉ với phụ thuộc test cần, gán theo tên; `stubProviders(...tokens)` tạo provider rỗng, đặt đầu mảng `providers` | Unit và integration test dựng service gộp |
| `transaction.ts` | `fakeTransaction()` (noop: `runInTransaction(fn)` chạy `fn` trực tiếp) + `fakeTransactionWithRollback(committed)` (ném lại lỗi, đánh dấu `committed=false`) — mô phỏng OPEN-09 strict outbox (`MongooseTransactionService` thật cần replica set nên không dùng được ở unit) | Unit test cần transaction |
| `test-infra.ts` | Detect Mongo rs0 + Redis + MinIO; fix dynamic-import `os` cho driver mongodb@7 trong Jest VM; `describe.skip` khi thiếu hạ tầng. URI mặc định trong code: `mongodb://127.0.0.1:27018/?replicaSet=rs0`, `redis://127.0.0.1:6380`, `http://127.0.0.1:9002` | Chỉ integration test |
| `resolve-import.ts` | Quét import/export bằng regex (không AST) để phân tầng theo hậu tố tên file (`layerOf()`). `ROOT_DIR = path.resolve(__dirname, '..', '..')` (từ `test/helpers/` về `src/backend/`), `SRC_DIR`, `MODULES_DIR`, `SHARED_DIR` | Chỉ `unit/arch/` (`clean-architecture`, `modular-monolith`) |

Quy tắc import thật (kiểm tra trong `unit/datasets/data-view.spec.ts` + `unit/arch/clean-architecture.spec.ts`):
- Spec trong `test/unit/<domain>/` dùng `'../../helpers/...'` (lên 2 cấp tới `test/helpers/`) và `'../../../src/...'` (lên 3 cấp tới `src/`).
- Riêng `unit/arch/clean-architecture.spec.ts` dùng `'../../helpers/resolve-import'` (không lên 3 cấp).
