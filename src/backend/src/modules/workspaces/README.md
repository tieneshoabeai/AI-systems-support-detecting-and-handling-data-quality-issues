# Module `workspaces` — Không Gian Làm Việc

Sở hữu không gian làm việc (`workspaces`), thành viên, hạn mức số lượng workspace mỗi người dùng, dung lượng lưu trữ đã dùng và luồng nhượng quyền/rời nhóm. Cung cấp `WORKSPACE_CONTEXT_PORT` cho CASL để các module kiểm tra quyền theo workspace. Template: Simple, 13 tệp `.ts`.

## 1. Vị trí và vai trò

- Đường dẫn: `src/backend/src/modules/workspaces/`
- Template: Simple (phẳng/service-based, 13 tệp `.ts`).
- Sở hữu: collection `workspaces`.
- Cung cấp: `WORKSPACE_REPOSITORY_PORT`, `WORKSPACE_ACCESS_PORT`, `WORKSPACE_CONTEXT_PORT` (qua `WorkspacesModule`), `WorkspacePolicyLoader`, `WorkspacesService`, entity `Workspace`, `WORKSPACE_ROLES` / `resolveWorkspaceRole` (qua [`index.ts`](./index.ts)).
- Phụ thuộc: `users` (`UsersModule`, `USER_REPOSITORY_PORT` để kiểm tra người tạo, tìm người dùng theo email và lấy hồ sơ thành viên), `shared` (`JwtAuthGuard`, `PoliciesGuard`, `WORKSPACE_CONTEXT_PORT`, `TRANSACTION_PORT`, `OUTBOX_PORT`, `WORKSPACE_OUTBOX_EVENTS`, `EMAIL_SENDER_PORT`, mẫu email lời mời, phân trang keyset cursor, `resolveMongoSession`). Không phụ thuộc `projects`.
- Được dùng bởi: `projects` (`WORKSPACE_REPOSITORY_PORT` và lắng nghe `WORKSPACE_OUTBOX_EVENTS.DELETED`), `datasets` (`WORKSPACE_ACCESS_PORT` kiểm tra hạn mức upload và cộng/trừ dung lượng), `feedback` và `realtime` (`WORKSPACE_ACCESS_PORT` phân giải vai trò thành viên), `overview` (`WORKSPACE_REPOSITORY_PORT` và `WorkspacePolicyLoader`), `shared` (`PoliciesGuard` nạp `WORKSPACE_CONTEXT_PORT`).

## 2. Cây thư mục đầy đủ (13 tệp `.ts`)

```text
workspaces/
├── workspaces.controller.ts     # @Controller('workspaces'), 10 route + 6 Zod schema DTO
├── workspaces.service.ts        # WorkspacesService: 14 method CRUD, thành viên, lời mời, quota, cascade
├── workspaces.repository.ts     # Hiện thực WORKSPACE_REPOSITORY_PORT (Mongoose, keyset cursor, khóa lạc quan)
├── workspace.schema.ts          # WorkspaceSchema & WorkspaceMemberSchema (version, storage_used_bytes, index)
├── workspace.mapper.ts          # toWorkspaceEntity (reconstitute), toMemberRecord, toMemberPersistence
├── workspace.response.ts        # toWorkspaceResponse, toWorkspaceResponses (ẩn deletedAt)
├── workspaces.types.ts          # Entity Workspace, WORKSPACE_ROLES, MAX_WORKSPACES_PER_USER, sự kiện, port
├── workspaces.utils.ts          # memberSortSpec phục vụ sắp xếp & keyset cursor danh sách thành viên
├── workspace-access.adapter.ts  # Hiện thực WORKSPACE_ACCESS_PORT ủy quyền sang WorkspacesService
├── workspace-context.adapter.ts # Hiện thực WORKSPACE_CONTEXT_PORT cho CASL (fail-safe)
├── workspace-policy.loader.ts   # WorkspacePolicyLoader nạp workspace theo :id cho @PolicyResource
├── workspaces.module.ts         # Khai báo WorkspaceSchema, WorkspacesController, service, adapter, loader
└── index.ts                     # Public contract của module
```

## 3. Mô hình nghiệp vụ, cổng và sự kiện ([`workspaces.types.ts`](./workspaces.types.ts), [`workspace.schema.ts`](./workspace.schema.ts), [`workspace-context.adapter.ts`](./workspace-context.adapter.ts), [`workspace-policy.loader.ts`](./workspace-policy.loader.ts))

- Entity `Workspace`: `Workspace.create()` gán người tạo làm `owner` duy nhất trong `members`, `storageUsedBytes = 0`, `version = 1` và gắn domain event `workspace.created`; `rename()` kiểm tra tên (1..100 ký tự) và mô tả (tối đa 500 ký tự); `addMember()` chặn trùng thành viên; `removeMember()` chặn xóa Owner; `leave()` bắt buộc Owner nhượng quyền trước; `transferOwnershipTo()` hạ Owner cũ xuống `member` và nâng mục tiêu thành `owner`; `adjustStorageUsed()` chặn dung lượng âm.
- Vai trò & hạn mức: `WORKSPACE_ROLES = ['owner', 'member']` (`resolveWorkspaceRole` chuẩn hóa cả giá trị cũ `editor`/`viewer` về `member`). `MAX_WORKSPACES_PER_USER = 20` giới hạn số workspace tối đa mà một tài khoản `analyst` được sở hữu (`admin` không giới hạn); hạn mức dung lượng lưu trữ khi nạp dataset kiểm tra qua `checkWorkspaceUploadQuota`.
- Schema & phiên bản: `WorkspaceSchema` lưu `version` (tăng khi cập nhật hoặc nhượng quyền), đánh index trên `{ owner_id: 1, deleted_at: 1 }`, `{ 'members.user_id': 1, deleted_at: 1 }`, `{ name: 1 }`, `{ last_accessed_at: -1, deleted_at: 1 }`. `WorkspacesRepository` gắn Mongo session qua `resolveMongoSession` cho các truy vấn/cập nhật trong transaction.
- Adapter & policy loader: `WorkspaceAccessAdapter` mở 3 thao tác qua `WORKSPACE_ACCESS_PORT` (`resolveUserWorkspaceRole`, `incrementStorageUsed`, `checkWorkspaceUploadQuota`); `WorkspaceContextAdapter` trả context rỗng thay vì ném lỗi khi gặp sự cố truy vấn (fail-safe); `WorkspacePolicyLoader` nạp workspace theo `:id` để `PoliciesGuard` kiểm tra quyền mức thực thể.
- Sự kiện & xóa dây chuyền: `WORKSPACE_EVENTS` gồm các domain event trên entity (`workspace.created`, `workspace.member_added`, `workspace.member_removed`, `workspace.owner_transferred`) và `DELETED` = `WORKSPACE_OUTBOX_EVENTS.DELETED` (`WORKSPACE_DELETED`). `deleteWorkspace` thực hiện xóa mềm và ghi `WORKSPACE_DELETED` vào `OUTBOX_PORT` trong cùng một transaction (`TRANSACTION_PORT`) để `projects` xóa mềm dây chuyền các dự án bên trong.

## 4. Method của `WorkspacesService` ([`workspaces.service.ts`](./workspaces.service.ts) — 14 method)

| Method | Mô tả |
|---|---|
| `createWorkspace(userId, dto)` | Kiểm tra hạn mức `MAX_WORKSPACES_PER_USER` (20) với `analyst`, tạo workspace (người tạo là `owner`), thêm thành viên hoặc gửi email lời mời cho `member_emails`. |
| `listWorkspaces(user, q)` | Danh sách workspace phân trang keyset cursor (`search`, `role`, `sort`, `cursor`, `limit`); `admin` xem toàn hệ thống, `analyst` xem workspace mình tham gia. |
| `getWorkspaces(user)` | Lấy danh sách workspace còn hoạt động của người dùng (`admin` lấy toàn bộ). |
| `getWorkspaceById(id, touch?)` | Tra cứu workspace theo ObjectId hợp lệ, tùy chọn cập nhật `lastAccessedAt`. |
| `updateWorkspace(id, dto)` | Đổi tên/mô tả qua `Workspace.rename()`, hỗ trợ khóa lạc quan `expectedVersion` (`ConflictError` khi lệch). |
| `deleteWorkspace(id)` | Xóa mềm workspace và ghi `WORKSPACE_DELETED` vào outbox trong cùng transaction (strict — lỗi ghi outbox rollback cả `softDelete`). |
| `listMembers(workspaceId, q)` | Danh sách thành viên kèm hồ sơ (`email`, `firstName`, `lastName`, `avatarUrl`), lọc `role`/`search` và phân trang keyset cursor. |
| `addMember(workspaceId, dto, invitedByUserId?)` | Nếu email đã có tài khoản thì thêm trực tiếp (`invited: false`, hạ `owner` thành `member`); nếu chưa có thì gửi email lời mời (`invited: true`). |
| `removeMember(workspaceId, memberUserId)` | Xóa thành viên khỏi workspace (entity chặn xóa Owner). |
| `transferOwner(workspaceId, actorUserId, dto)` | Nhượng quyền Owner cho thành viên theo email kèm `expectedVersion` bắt buộc (`ConflictError` khi lệch `version`). |
| `leaveWorkspace(workspaceId, userId)` | Thành viên tự rời workspace (Owner phải nhượng quyền trước). |
| `incrementStorageUsed(workspaceId, deltaBytes)` | Cộng/trừ `storage_used_bytes` (strict, không nuốt lỗi để bảo toàn transaction/retry). |
| `checkWorkspaceUploadQuota(workspaceId, incomingBytes, quotaBytes)` | Chặn upload vượt hạn mức dung lượng workspace (`RateLimitExceededError`). |
| `resolveUserWorkspaceRole(workspaceId, userId)` | Phân giải vai trò `'owner' \| 'member' \| null` của người dùng trong workspace. |

## 5. Route đầy đủ ([`workspaces.controller.ts`](./workspaces.controller.ts) — 10 route)

| Phương thức | Đường dẫn đầy đủ | Bảo vệ | Mô tả |
|---|---|---|---|
| POST | `/api/v1/workspaces` | JWT + `can(Create, 'Workspace')` | Tạo không gian làm việc mới, hỗ trợ mời kèm `member_emails` (WS-01). |
| GET | `/api/v1/workspaces` | JWT + `can(Read, 'Workspace')` | Danh sách workspace phân trang keyset cursor, tìm kiếm, lọc `role`, sắp xếp (WS-02). |
| GET | `/api/v1/workspaces/:id` | JWT + `WorkspacePolicyLoader` (`Read`) | Xem chi tiết workspace và cập nhật `lastAccessedAt` (WS-03). |
| PATCH | `/api/v1/workspaces/:id` | JWT + `WorkspacePolicyLoader` (`Update`) | Cập nhật tên/mô tả, hỗ trợ `expectedVersion` (WS-04). |
| DELETE | `/api/v1/workspaces/:id` | JWT + `WorkspacePolicyLoader` (`Delete`) | Xóa mềm workspace và phát sự kiện cascade sang `projects` (WS-05, 204). |
| GET | `/api/v1/workspaces/:id/members` | JWT + `WorkspacePolicyLoader` (`Read`) | Danh sách thành viên phân trang keyset cursor, tìm kiếm/lọc/sắp xếp (WS-06). |
| POST | `/api/v1/workspaces/:id/members` | JWT + `WorkspacePolicyLoader` (`Update`) | Thêm thành viên hoặc gửi lời mời qua email nếu chưa có tài khoản (WS-07). |
| DELETE | `/api/v1/workspaces/:id/members/:userId` | JWT + `WorkspacePolicyLoader` (`Update`) | Xóa thành viên khỏi workspace. |
| POST | `/api/v1/workspaces/:id/transfer-owner` | JWT + `WorkspacePolicyLoader` (`Update`) | Nhượng quyền Workspace Owner, bắt buộc `expectedVersion` (WS-09). |
| POST | `/api/v1/workspaces/:id/leave` | JWT + `WorkspacePolicyLoader` (`Read`) | Thành viên rời workspace (WS-10). |

## 6. Bất biến và cấm kỵ

- Mỗi workspace luôn có đúng một Owner (`ownerId` khớp thành viên có `role = 'owner'`); Owner không thể bị xóa và không thể rời nhóm khi chưa nhượng quyền.
- Không xóa cứng workspace; xóa mềm bắt buộc nằm chung transaction với bản ghi outbox `WORKSPACE_DELETED`.
- `incrementStorageUsed` không nuốt lỗi: lỗi cập nhật dung lượng phải ném ra để rollback transaction hoặc kích hoạt cơ chế retry của Inbox.
- Lỗi gửi email lời mời (SMTP chưa cấu hình hoặc lỗi mạng) chỉ ghi cảnh báo, không làm hỏng thao tác tạo workspace hay thêm thành viên.
- `WorkspaceContextAdapter` chịu lỗi: sự cố truy vấn trả context rỗng để không làm sập toàn bộ request.
- Module khác chỉ import qua [`index.ts`](./index.ts), không import sâu tệp nội bộ.

## 7. Test liên quan

`test/unit/workspaces/` (`workspace-entity.spec.ts`, `workspaces.spec.ts`, `workspace-invitation-email.spec.ts`), `test/unit/workflows/cascade-workspace-delete.spec.ts`, `test/unit/arch/open-09-strict-transaction.spec.ts`, `test/integration/` (`repositories.spec.ts`, `cascade-delete.spec.ts`, `open09-transaction-rollback.spec.ts`), `test/e2e/workspace-project.e2e-spec.ts`, `test/e2e/security/authorization.e2e-spec.ts`.
