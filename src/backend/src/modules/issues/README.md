# Module `issues` — Báo Cáo Sự Cố

Kênh báo cáo sự cố của người dùng và xử lý của quản trị: tạo/sửa/xem báo cáo, tải tệp đính kèm, quản trị duyệt trạng thái bằng khóa lạc quan. Template: Simple, 9 tệp `.ts`.

## 1. Vị trí và vai trò

- Đường dẫn: `src/backend/src/modules/issues/`
- Template: Simple (phẳng/service-based, 9 tệp `.ts`).
- Sở hữu: collection `issue_reports` + tệp đính kèm trên Storage.
- Cung cấp: `ISSUE_REPORT_REPOSITORY_PORT`, `IssuesService`, entity `IssueReport` (`IssueReportEntity`), hằng trạng thái/loại (`ISSUE_STATUSES`, `ISSUE_TYPES`, `ALLOWED_ISSUE_TRANSITIONS`, `USER_EDITABLE_ISSUE_STATUSES`).

## 2. Cây thư mục đầy đủ (9 tệp `.ts`)

```text
issues/
├── issues.controller.ts     # @Controller() bare, 9 route + Zod schema DTO + ghi audit log
├── issues.service.ts        # IssuesService: 9 method nghiệp vụ (báo cáo, trạng thái, đính kèm)
├── issues.repository.ts     # Hiện thực ISSUE_REPORT_REPOSITORY_PORT (Mongoose, list keyset, khóa lạc quan)
├── issue-report.schema.ts   # IssueReportSchema (attachments, context, status, version, deleted_at)
├── issue.mapper.ts          # toIssueEntity (reconstitute), toIssuePersistence
├── issues.types.ts          # Entity IssueReport, ISSUE_STATUSES, ISSUE_TYPES, ISSUE_EVENTS, port & kiểu
├── issues.utils.ts          # toResponse (ẩn storageKey, gắn downloadUrl), dispatchViaPorts
├── issues.module.ts         # Khai báo controller, IssuesService, IssuesRepository, port
└── index.ts                 # Public contract của module
```

## 3. Mô hình nghiệp vụ và sự kiện ([`issues.types.ts`](./issues.types.ts))

- Entity `IssueReport`: `MAX_ISSUE_TITLE_LENGTH` (200), `MAX_ISSUE_DESCRIPTION_LENGTH` (5000), `MAX_ATTACHMENT_SIZE_BYTES` (10MB), `MAX_ATTACHMENT_FILENAME_LENGTH` (255). `IssueReport.create()` đặt `status = 'new'` và phát `ISSUE_EVENTS.CREATED` (`issue.created`); `updateByUser()` chỉ cho khi `isUserEditableIssueStatus(status)` (tức `needs_info`) rồi tự quay về `in_progress`; `transitionTo(next)` kiểm tra `assertAllowedIssueTransition` và phát `ISSUE_EVENTS.STATUS_CHANGED` (`issue.status_changed`, kèm `issue.needs_info` / `issue.resolved`).
- Trạng thái: `ISSUE_STATUSES` (`new`, `needs_info`, `in_progress`, `resolved`, `closed`), `ALLOWED_ISSUE_TRANSITIONS` (`new -> in_progress/needs_info`, `needs_info -> in_progress`, `in_progress -> resolved/new/needs_info`, `resolved -> closed`), `USER_EDITABLE_ISSUE_STATUSES = ['needs_info']`.
- Phân loại: `ISSUE_TYPES` (`function_error`, `display_error`, `data_error`, `feature_feedback`, `other`) để lọc và thống kê.

## 4. Method của `IssuesService` ([`issues.service.ts`](./issues.service.ts) — 9 method)

| Method | Mô tả |
|---|---|
| `createReport(userId, dto)` | Chuẩn hóa `workspaceId`/`occurredAt`, gọi `IssueReport.create()` (`status = 'new'`) và lưu DB. |
| `listMine(userId, query)` | Danh sách báo cáo của chính mình (`userId`), lọc `status`, phân trang keyset cursor (`CursorCodec`). |
| `getMine(userId, id)` | Chi tiết báo cáo của chính mình (`findByIdForUser`). |
| `updateMyReport(userId, id, input)` | Chỉ khi `needs_info` mới được sửa `title`, `description`, gỡ `removeAttachmentIds`; kiểm tra `expectedVersion`, tự chuyển về `in_progress` và xóa tệp đã gỡ qua `STORAGE_PORT` (best-effort). |
| `uploadAttachment(userId, role, issueId, file)` | Kiểm tra quyền, MIME (`image/png`, `image/jpeg`, `application/pdf`), dung lượng `<= 10MB`, tối đa 3 tệp; upload qua `STORAGE_PORT` và lưu metadata vào `attachments`. |
| `downloadAttachment(userId, role, issueId, attachmentId)` | Kiểm tra quyền (chủ báo cáo hoặc `admin`), trả stream tệp từ `STORAGE_PORT` (không lộ `storageKey`). |
| `listForAdmin(query)` | Danh sách toàn hệ thống cho quản trị, lọc `status`, sắp xếp và phân trang keyset cursor. |
| `getForAdmin(id, role)` | Chi tiết báo cáo cho `admin` (vai trò khác ném `ForbiddenError`). |
| `updateStatus(id, role, status, expectedVersion)` | Quản trị (`admin`) đổi trạng thái qua `transitionTo()`, kiểm tra khóa lạc quan `expectedVersion` (sai version ném `ConflictError`), đẩy thông báo `issue_needs_info` / `issue_resolved` qua `dispatchViaPorts`. |

## 5. Route đầy đủ (9 route)

| Phương thức | Đường dẫn đầy đủ | Bảo vệ | Mô tả |
|---|---|---|---|
| POST | `/api/v1/issues` | JWT | Tạo báo cáo (ISSUE-01, 201). |
| GET | `/api/v1/issues` | JWT | Danh sách báo cáo của tôi, keyset (ISSUE-02). |
| GET | `/api/v1/issues/:id` | JWT | Chi tiết báo cáo của tôi (ISSUE-03). |
| PATCH | `/api/v1/issues/:id` | JWT | Sửa khi `needs_info`, cần `expectedVersion` (ISSUE-EDIT, audit log). |
| POST | `/api/v1/issues/:id/attachments` | JWT | Upload đính kèm (png/jpg/pdf, <=10MB, tối đa 3, audit log). |
| GET | `/api/v1/issues/:id/attachments/:attachmentId` | JWT | Tải tệp (kiểm tra quyền, audit log). |
| GET | `/api/v1/admin/issues` | JWT + `Roles('admin')` | Danh sách toàn hệ thống (ISSUE-04, analyst 403). |
| GET | `/api/v1/admin/issues/:id` | JWT + `Roles('admin')` | Chi tiết (quản trị). |
| PATCH | `/api/v1/admin/issues/:id/status` | JWT + `Roles('admin')` | Đổi trạng thái, cần `expectedVersion` (audit log). |

## 6. Bất biến và cấm kỵ

- Vòng đời trạng thái có kiểm soát; user thường không tự đóng/mở tùy ý và không được sửa `issueType`.
- Tệp qua `STORAGE_PORT` (S3/R2 hoặc local), không lưu base64 trong Mongo; tuyệt đối không lộ `storageKey` ra API (`toResponse` lược bỏ).
- Mọi đổi trạng thái, tự sửa báo cáo, upload và tải tệp đều ghi audit qua `AUDIT_LOGGER_PORT`.
- Module khác chỉ import qua [`index.ts`](./index.ts), không import sâu tệp nội bộ.

## 7. Test liên quan

`test/unit/issues/` (entity, transition), `test/unit/workflows/step1-remember-me-and-issue-needs-info.spec.ts`, `test/e2e/issues-admin.e2e-spec.ts`.
