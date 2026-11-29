# Module `datasets` — Nhập CSV, Lược Đồ, Bản Ghi

Sở hữu toàn bộ dữ liệu thô: collection `datasets` (metadata) + `datasetrecords` (từng dòng) + tệp CSV gốc trên Storage. Là nguồn thật cho `data-view` (đọc bản ghi qua `RECORD_QUERY_PORT`) và `analysis` (quét toàn bộ bản ghi). Một dự án tối đa một dataset. Template: Simple, 20 tệp `.ts`.

## 1. Vị trí và vai trò

- Đường dẫn: `src/backend/src/modules/datasets/`
- Template: Simple (phẳng/service-based, 20 tệp `.ts`).
- Sở hữu: collection `datasets`, `datasetrecords` (insert-only, unique index `{ dataset_id: 1, row_index: 1 }`) và tệp CSV gốc trên Storage (`raw_files/${datasetId}.csv`).
- Cung cấp: `DatasetsRepository`, `DATASET_REPOSITORY_PORT`, `RECORD_QUERY_PORT`, `SchemaInferenceService`, `DatasetPolicyLoader` (qua `DatasetsModule`), cùng `DatasetsService`, entity `Dataset`, `COLUMN_DATA_TYPES`, `stableColumnKey`, các hằng giới hạn (`MAX_FILE_BYTES`, `MAX_COLUMNS`, `IMPORT_BATCH_SIZE`, `SAMPLE_ROWS_CAP`), `makeFinding`, `coerceBoolean`, `isBlankValue` (qua [`index.ts`](./index.ts)).
- Phụ thuộc: `projects` (`ProjectsModule`, `PROJECT_ACCESS_PORT` kiểm tra dự án & bật/tắt `hasDataset`, `ProjectScopePolicyLoader` cho route `:projectId`), `workspaces` (`WorkspacesModule`, `WORKSPACE_ACCESS_PORT` kiểm tra hạn ngạch `checkWorkspaceUploadQuota` & cộng/trừ `incrementStorageUsed`), `audit` (`AUDIT_LOGGER_PORT` từ `@Global() AuditModule` ghi `DATASET_FILE_DOWNLOADED`), `shared` (`StorageModule` / `STORAGE_PORT`, `OutboxModule` / `OUTBOX_PORT`, `TRANSACTION_PORT`, `DOMAIN_EVENT_HANDLER_REGISTRY`, `PROJECT_OUTBOX_EVENTS` / `DATASET_OUTBOX_EVENTS`, `JwtAuthGuard`, `PoliciesGuard`, keyset cursor `decodeRecordCursor` / `encodeRecordCursor`, `resolveMongoSession`).
- Được dùng bởi: `data-view` (`DatasetsModule`, `DATASET_REPOSITORY_PORT`, `RECORD_QUERY_PORT`, `DatasetPolicyLoader`, `coerceBoolean`, `isBlankValue`), `analysis` (`DatasetsModule`, `DATASET_REPOSITORY_PORT`, `RECORD_QUERY_PORT`).

## 2. Cây thư mục đầy đủ (20 tệp `.ts`)

```text
datasets/
├── datasets.controller.ts               # @Controller() bare, 6 route đường dẫn đầy đủ (upload busboy, đọc, tải tệp, xóa)
├── datasets.service.ts                  # DatasetsService: 9 method ingest CSV 2 đoạn, đọc schema/tệp, xóa, cascade
├── schema-inference.service.ts          # SchemaInferenceService: suy kiểu cột, missingCount, isPii, columnIssues
├── dataset-finding.service.ts           # DatasetFindingService: gom & sắp xếp phát hiện lỗi cấu trúc/dữ liệu CSV
├── datasets.repository.ts               # Hiện thực DATASET_REPOSITORY_PORT (Mongoose, updateById khóa ở INGESTING)
├── record-query.repository.ts           # Hiện thực RECORD_QUERY_PORT (listAllRecords, listRecords, queryRecords, getColumnStats/Values*)
├── dataset.schema.ts                    # DatasetSchema (columns, column_issues, findings, storage_released, index)
├── dataset-record.schema.ts             # DatasetRecordSchema insert-only (dataset_id, row_index, props c0..cN)
├── dataset.mapper.ts                    # toDatasetEntity (reconstitute), toColumnPersistence
├── dataset.response.ts                  # toDatasetResponse (ẩn storageKey khỏi phản hồi JSON)
├── datasets.types.ts                    # Entity Dataset, COLUMN_DATA_TYPES, stableColumnKey, hằng giới hạn, sự kiện, port
├── datasets.utils.ts                    # assertCsvMagicBytes, unsupportedFileType, validationError, newHexId
├── csv-delimiter.util.ts                # SUPPORTED_DELIMITER ',', assertCommaDelimitedCsv, stripBom
├── pii-heuristic.util.ts                # inferPiiFlags, isLikelyPiiColumnName (từ khóa tên cột Việt/Anh đã bỏ dấu)
├── finding.util.ts                      # makeFinding, compareFindingsBySeverity, kiểu DatasetFinding
├── value-coercion.util.ts               # coerceValue, coerceBoolean, parseDateAsVietnamTime (Asia/Ho_Chi_Minh)
├── dataset-policy.loader.ts             # DatasetPolicyLoader nạp dataset theo :id chống IDOR
├── cascade-dataset-event.subscriber.ts  # Đăng ký consumer 'cascade-project-datasets' nhận PROJECT_DELETED
├── datasets.module.ts                   # Khai báo 2 schema, DatasetsController, 3 service, 2 repository, loader, subscriber
└── index.ts                             # Public contract của module
```

## 3. Mô hình nghiệp vụ, cổng và dịch vụ phụ trợ

- Entity `Dataset` & hằng giới hạn ([`datasets.types.ts`](./datasets.types.ts)): vòng đời `INGESTING -> READY | FAILED`. `Dataset.create()` kiểm tra chỉ nhận `.csv`, bắt buộc có header, `fileSizeBytes <= MAX_FILE_BYTES` (50 MB = `52428800`), `MAX_COLUMNS` (`1000`), `IMPORT_BATCH_SIZE` (`5000`), `SAMPLE_ROWS_CAP` (`500`); khóa cột bất biến `c{i}` (`stableColumnKey`); `markReady()` chốt lược đồ & phát `DATASET_EVENTS.INGESTED`, `markFailed()` ghi trạng thái lỗi.
- Ràng buộc CSV, ép kiểu & PII ([`csv-delimiter.util.ts`](./csv-delimiter.util.ts), [`value-coercion.util.ts`](./value-coercion.util.ts), [`pii-heuristic.util.ts`](./pii-heuristic.util.ts)): chỉ nhận dấu phẩy `,` (`assertCommaDelimitedCsv` từ chối tệp phân cách bằng `;`, `\t`, `|`; `stripBom` gỡ BOM UTF-8 ở cột đầu); `coerceValue` ép chuỗi CSV sang `number`, `boolean`, `date` (múi giờ `Asia/Ho_Chi_Minh`) ngay lúc ghi để khớp BSON type trong MongoDB; `inferPiiFlags` gắn cờ `isPii` tự động theo tên cột (có danh sách từ khóa loại trừ như `company_name`, `ten_cong_ty`).
- Cổng truy vấn bản ghi ([`record-query.repository.ts`](./record-query.repository.ts)): hiện thực `RECORD_QUERY_PORT` (`listAllRecords`, `resolveColumnKey`, `listRecords`, `queryRecords`, `getColumnStats`, `getColumnValues`, `getColumnValuesBatch` — trong đó `analysis` gọi `listAllRecords`, còn `data-view` gọi `listRecords`, `queryRecords`, `getColumnStats`, `getColumnValuesBatch`), mọi phân trang dùng keyset cursor trên `(row_index, _id)`, không dùng `skip`.
- Ingest CSV hai đoạn & xóa dây chuyền ([`datasets.service.ts`](./datasets.service.ts), [`cascade-dataset-event.subscriber.ts`](./cascade-dataset-event.subscriber.ts)):
  - Đoạn A chạy ngoài transaction (tránh vượt trần ~16 MB `TransactionTooLarge` của MongoDB): vừa `uploadStream` tệp gốc lên `STORAGE_PORT` vừa parse `fast-csv` 2 pha (giữ `SAMPLE_ROWS_CAP` dòng đầu suy schema, sau đó ép kiểu và chèn lô `IMPORT_BATCH_SIZE`). Đoạn B chạy trong một transaction (`TRANSACTION_PORT`): cập nhật dataset `READY` + `projects.setHasDataset(projectId, true)` + `workspaces.incrementStorageUsed` + ghi `DATASET_OUTBOX_EVENTS.INGESTED` vào `OUTBOX_PORT` (strict). Khi lỗi, `cleanupOnFailure` xóa tệp trên Storage + xóa `datasetrecords` đã ghi dở và chuyển `Dataset` sang `FAILED`.
  - `CascadeDatasetEventSubscriber` đăng ký consumer `'cascade-project-datasets'` lắng nghe `PROJECT_OUTBOX_EVENTS.DELETED`, gọi `DatasetsService.handleEvent` → `cascadeProjectDatasets` để xóa mềm dataset + xóa `datasetrecords`, dọn tệp R2 (`fileExists` phân biệt tệp đã xóa với lỗi R2 để ném `StorageCleanupError` cho Inbox retry) và trừ `storage_used` đúng một lần nhờ cờ `storage_released`.
- Service phụ trợ trong module:
  - [`schema-inference.service.ts`](./schema-inference.service.ts) (`SchemaInferenceService`): suy luận `dataType` (`number`/`boolean`/`date`/`string` với ngưỡng `0.8`), đếm `missingCount`, gắn cờ `isPii` tự động và phát hiện lỗi tên cột header (`empty_name`, `whitespace_only`, `duplicate_name`).
  - [`dataset-finding.service.ts`](./dataset-finding.service.ts) (`DatasetFindingService`): chuyển lỗi tên cột (mức `high`), dòng trống và dấu phẩy không bọc ngoặc kép thành danh sách `DatasetFinding` kèm vị trí dòng/cột cụ thể, gộp và sắp xếp theo mức độ nghiêm trọng.

## 4. Method của `DatasetsService` ([`datasets.service.ts`](./datasets.service.ts) — 9 method)

| Method | Mô tả |
|---|---|
| `cascadeProjectDatasets(projectId, workspaceId?)` | Xóa mềm dataset + xóa `datasetrecords`, dọn tệp CSV trên Storage và trừ `storage_used` một lần duy nhất (`storage_released`) khi dự án bị xóa. |
| `handleEvent(eventType, payload)` | Điểm vào nhận envelope `PROJECT_DELETED` từ `CascadeDatasetEventSubscriber` và ủy quyền sang `cascadeProjectDatasets`. |
| `deleteDataset(id)` | Xóa mềm dataset + xóa `datasetrecords`, gỡ cờ `hasDataset` của dự án và trừ `storage_used` của workspace trong cùng một transaction (`TRANSACTION_PORT`). |
| `ingestDatasetStream(params)` | Kiểm tra định dạng `.csv`/magic bytes/hạn ngạch, stream tệp lên Storage song song với parse `fast-csv` ép kiểu 2 pha (Đoạn A) và chốt `READY` + outbox `DATASET_INGESTED` trong transaction (Đoạn B); `params = { projectId, fileStream, fileName, mimeType, contentLength? }`. |
| `mapPropsToOriginalNames(columns, props)` | Ánh xạ bản đồ ô từ khóa ổn định `c0..cN` về `originalName` của từng cột (`null` nếu thiếu). |
| `downloadDatasetFile(id)` | Kiểm tra ObjectId và mở stream tải tệp CSV gốc từ `STORAGE_PORT` kèm metadata phục vụ ghi audit. |
| `getDatasetById(id)` | Tra cứu entity `Dataset` đang hoạt động theo `id` (`NotFoundError` nếu không có hoặc đã xóa mềm). |
| `getDatasetByProjectId(projectId)` | Lấy entity `Dataset` hiện hành của dự án (trả `null` nếu dự án chưa có dataset). |
| `getDatasetSchema(id)` | Trả danh sách cột `DatasetColumn[]` (`c0..cN`, kiểu dữ liệu, `originalName`, `missingCount`, `isPii`) của dataset. |

## 5. Route đầy đủ ([`datasets.controller.ts`](./datasets.controller.ts) — 6 route, `@Controller()` bare)

| Phương thức | Đường dẫn đầy đủ | Bảo vệ | Mô tả |
|---|---|---|---|
| POST | `/api/v1/projects/:projectId/datasets/upload` | JWT + `ProjectScopePolicyLoader` (`Create`) | Streaming upload tệp CSV duy nhất qua `busboy` (giới hạn 50 MB, F4.1, 201). |
| GET | `/api/v1/projects/:projectId/datasets` | JWT + `ProjectScopePolicyLoader` (`Read`) | Lấy thông tin dataset hiện hành của dự án (F4.2). |
| GET | `/api/v1/datasets/:id` | JWT + `DatasetPolicyLoader` (`Read`) | Chi tiết dataset, ẩn `storageKey` qua `toDatasetResponse` (F4.3). |
| DELETE | `/api/v1/datasets/:id` | JWT + `DatasetPolicyLoader` (`Delete`) | Xóa mềm dataset + giải phóng cờ `hasDataset` của dự án và hạn ngạch workspace (F4.5, 204). |
| GET | `/api/v1/datasets/:id/file` | JWT + `DatasetPolicyLoader` (`Read`) | Tải tệp gốc `.csv` dạng stream trực tiếp, ghi audit `DATASET_FILE_DOWNLOADED` (FILE-01). |
| GET | `/api/v1/datasets/:id/schema` | JWT + `DatasetPolicyLoader` (`Read`) | Xem lược đồ cột với khóa ổn định `c0..cN` (F4.6). |

## 6. Bất biến và cấm kỵ

- Chỉ nhận `.csv` (kiểm tra đuôi tệp, chặn MIME Excel, kiểm tra magic bytes `PK`/OOXML, OLE2, NUL), dấu phân cách bắt buộc là `,`, có header, tối đa 50 MB / 1000 cột; mỗi dự án gắn tối đa một dataset hoạt động (`project.hasDataset`).
- Bản chụp bất biến sau khi nạp: không có route sửa giá trị ô, tên cột, tên dataset hay cờ PII; `DatasetsRepository.updateById` chỉ cập nhật tài liệu đang ở `status: 'INGESTING'`; `datasetrecords` là insert-only.
- Khóa cột `c{i}` bất biến theo vị trí cột gốc; `storageKey` bị loại bỏ ở mọi phản hồi JSON (`toDatasetResponse`), chỉ dùng nội bộ khi tải/xóa tệp.
- Xóa trực tiếp (`deleteDataset`) và Đoạn B khi nạp (`ingestDatasetStream`) bắt buộc chạy trong transaction (`TRANSACTION_PORT`); cascade xóa dự án dùng cờ `storage_released` để không trừ trùng dung lượng khi retry.
- Module khác chỉ import qua [`index.ts`](./index.ts), không import sâu tệp nội bộ.

## 7. Test liên quan

`test/unit/datasets/`, `test/integration/record-query.spec.ts`, `test/e2e/dataset-dataview.e2e-spec.ts`.
