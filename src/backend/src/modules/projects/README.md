# Module `projects` — Dự Án

Sở hữu dự án (`projects`), thành viên dự án, trạng thái tiến độ gắn với cờ `hasDataset` (một dự án tối đa một dataset), chốt hoàn tất với khóa lạc quan (`expectedVersion`) và xóa dây chuyền qua sự kiện. Template: Simple, 16 tệp `.ts`.

## 1. Vị trí và vai trò

- Đường dẫn: `src/backend/src/modules/projects/`
- Template: Simple (phẳng/service-based, 16 tệp `.ts`).
- Sở hữu: collection `projects`.
- Cung cấp: `PROJECT_REPOSITORY_PORT`, `PROJECT_ACCESS_PORT`, `PROJECT_CONTEXT_PORT` (qua `ProjectsModule`), 3 policy loader (`ProjectPolicyLoader`, `ProjectScopePolicyLoader`, `WorkspaceScopePolicyLoader`), `ProjectsService`, entity `Project`, `PROJECT_MEMBER_ROLES` / `canAccessProject` / `canModerateProject` (qua [`index.ts`](./index.ts)).
- Phụ thuộc: `workspaces` (`WorkspacesModule`, `WORKSPACE_REPOSITORY_PORT` để kiểm tra workspace/thành viên, lọc phòng thủ workspace đã xóa qua `findDeletedIds`, suy diễn quyền theo workspace và nạp scope `:workspaceId`), `users` (`UsersModule`, `USER_REPOSITORY_PORT` để kiểm tra `owner_id`, tìm theo email và nạp hồ sơ thành viên), `shared` (`JwtAuthGuard`, `PoliciesGuard`, `PROJECT_CONTEXT_PORT`, `TRANSACTION_PORT`, `OUTBOX_PORT`, `DOMAIN_EVENT_HANDLER_REGISTRY`, `WORKSPACE_OUTBOX_EVENTS` / `PROJECT_OUTBOX_EVENTS`, phân trang keyset cursor, `resolveMongoSession`).
- Được dùng bởi: `datasets` (`PROJECT_ACCESS_PORT`, `ProjectScopePolicyLoader` và lắng nghe `PROJECT_OUTBOX_EVENTS.DELETED`), `analysis` (`PROJECT_ACCESS_PORT`, `ProjectScopePolicyLoader`), `feedback` và `realtime` (`PROJECT_ACCESS_PORT`), `overview` (`PROJECT_REPOSITORY_PORT`), `shared` (`PoliciesGuard` nạp `PROJECT_CONTEXT_PORT`).

## 2. Cây thư mục đầy đủ (16 tệp `.ts`)

```text
projects/
├── projects.controller.ts               # @Controller() bare, 12 route đường dẫn đầy đủ + 7 Zod schema DTO
├── projects.service.ts                  # ProjectsService: 18 method CRUD, thành viên, trạng thái, cascade
├── projects.repository.ts               # Hiện thực PROJECT_REPOSITORY_PORT (Mongoose, keyset cursor, khóa lạc quan)
├── project.schema.ts                    # ProjectSchema & ProjectMemberSchema (has_dataset, status, version, index)
├── project.mapper.ts                    # toProjectEntity (reconstitute), toMemberPersistence
├── project.response.ts                  # toProjectResponse, toProjectResponses (ẩn deletedAt)
├── projects.types.ts                    # Entity Project, PROJECT_MEMBER_ROLES, PROJECT_STATUSES, sự kiện, port
├── projects.utils.ts                    # projectMemberSortSpec phục vụ sắp xếp & keyset cursor thành viên
├── project-access.adapter.ts            # Hiện thực PROJECT_ACCESS_PORT ủy quyền sang ProjectsService
├── project-context.adapter.ts           # Hiện thực PROJECT_CONTEXT_PORT cho CASL (suy diễn vai trò 3 tầng, fail-safe)
├── project-policy.loader.ts             # ProjectPolicyLoader nạp project theo :id
├── project-scope-policy.loader.ts       # ProjectScopePolicyLoader nạp { id, project_id, workspace_id } theo :projectId
├── workspace-scope-policy.loader.ts     # WorkspaceScopePolicyLoader nạp { id, workspace_id, owner_id } theo :workspaceId
├── cascade-project-event.subscriber.ts  # Đăng ký consumer 'cascade-workspace-projects' nhận WORKSPACE_DELETED
├── projects.module.ts                   # Khai báo ProjectSchema, ProjectsController, service, adapter, 3 loader, subscriber
└── index.ts                             # Public contract của module
```

## 3. Mô hình nghiệp vụ, cổng và sự kiện ([`projects.types.ts`](./projects.types.ts), [`project.schema.ts`](./project.schema.ts), [`project-context.adapter.ts`](./project-context.adapter.ts), [`cascade-project-event.subscriber.ts`](./cascade-project-event.subscriber.ts))

- Entity `Project` & vòng đời trạng thái: `PROJECT_STATUSES = ['not_started', 'in_progress', 'completed']`. `Project.create()` khởi tạo `hasDataset = false`, `status = 'not_started'`, `version = 1` và đúng một thành viên `owner` (người tạo hoặc `owner_id` thuộc workspace). `setHasDataset(hasDataset)` tự suy ra trạng thái: khi có dataset và đang `not_started` thì chuyển sang `in_progress` (nếu đã `completed` mà vẫn còn dataset thì giữ nguyên); khi xóa dataset (`false`) thì trở về `not_started`. `markCompleted()` chỉ cho phép chuyển từ `in_progress` sang `completed`.
- Vai trò & suy diễn quyền 3 tầng: `PROJECT_MEMBER_ROLES = ['owner', 'member', 'viewer']`. `ProjectContextAdapter` (`PROJECT_CONTEXT_PORT`, fail-safe) và `resolveUserProjectRole` suy ra vai trò hiệu dụng: (1) có trong `project.members` → lấy đúng vai trò đã lưu; (2) là Workspace Owner → `owner` trên mọi dự án thuộc workspace; (3) là Workspace Member → mặc định `viewer`. `canModerateProject` chỉ cho phép `PROJ-OWNER` hoặc `WS-OWNER`.
- Ba policy loader chống IDOR: [`project-policy.loader.ts`](./project-policy.loader.ts) nạp `Project` theo `:id`; [`project-scope-policy.loader.ts`](./project-scope-policy.loader.ts) nạp `{ id, project_id, workspace_id }` theo `:projectId` cho các route tài nguyên con (`Dataset`, `Analysis`); [`workspace-scope-policy.loader.ts`](./workspace-scope-policy.loader.ts) nạp `{ id, workspace_id, owner_id }` theo `:workspaceId`.
- Schema & index: `ProjectSchema` lưu `version`, đánh compound index trên `{ workspace_id: 1, deleted_at: 1 }`, `{ workspace_id: 1, name: 1, deleted_at: 1 }`, `{ workspace_id: 1, deleted_at: 1, last_accessed_at: -1 }`, `{ status: 1, deleted_at: 1 }`; các thao tác ghi trong `ProjectsRepository` gắn Mongo session qua `resolveMongoSession`.
- Sự kiện & xóa dây chuyền:
  - Nhận: `CascadeProjectEventSubscriber` đăng ký consumer `'cascade-workspace-projects'` vào `DOMAIN_EVENT_HANDLER_REGISTRY` lắng nghe `WORKSPACE_OUTBOX_EVENTS.DELETED` (`WORKSPACE_DELETED`), gọi `ProjectsService.handleEvent` → `cascadeWorkspaceProjects` để xóa mềm toàn bộ project còn sống của workspace (idempotent). Song song, `listAllProjects` lọc phòng thủ `workspaces.findDeletedIds()` để ẩn ngay project thuộc workspace đã xóa mềm.
  - Phát: `deleteProject` thực hiện xóa mềm và ghi `PROJECT_EVENTS.DELETED_CASCADE` (`PROJECT_DELETED`, tức `PROJECT_OUTBOX_EVENTS.DELETED`) vào `OUTBOX_PORT` trong cùng một transaction (`TRANSACTION_PORT`, strict — lỗi ghi outbox rollback cả `softDelete`) để `datasets` xóa mềm dataset, xóa bản ghi, dọn file R2 và trừ dung lượng workspace.

## 4. Method của `ProjectsService` ([`projects.service.ts`](./projects.service.ts) — 18 method)

| Method | Mô tả |
|---|---|
| `createProject(workspaceId, userId, dto)` | Kiểm tra workspace tồn tại, tên không trùng trong workspace và `owner_id` (nếu có) thuộc workspace, tạo dự án mới. |
| `listProjectsByWorkspace(workspaceId, q)` | Danh sách dự án trong một workspace, phân trang keyset cursor (`search`, `status`, `sort`, `cursor`, `limit`). |
| `listAllProjects(userId, workspaceIds, q, isAdmin?)` | Danh sách dự án toàn hệ thống theo quyền người dùng (`admin` xem tất cả), lọc phòng thủ workspace đã xóa, phân trang keyset cursor. |
| `getProjectsByWorkspace(workspaceId)` | Lấy toàn bộ dự án chưa xóa của một workspace. |
| `getProjectById(id, touch?)` | Tra cứu dự án theo ObjectId hợp lệ, tùy chọn cập nhật `lastAccessedAt`. |
| `getWorkspaceName(workspaceId)` | Lấy tên workspace chứa dự án (phục vụ trả kèm `workspaceName` ở chi tiết dự án). |
| `updateProject(id, dto)` | Cập nhật tên/mô tả (kiểm tra trùng tên trong workspace), hỗ trợ khóa lạc quan `expectedVersion`. |
| `deleteProject(id)` | Xóa mềm dự án và ghi `PROJECT_DELETED` vào outbox trong cùng transaction (strict). |
| `markCompleted(projectId, expectedVersion?)` | Chốt trạng thái dự án từ `in_progress` sang `completed` kèm khóa lạc quan `expectedVersion` bắt buộc (`ConflictError` khi lệch). |
| `setHasDataset(projectId, hasDataset)` | Bật/tắt cờ `hasDataset` và tự cập nhật lại `status` tương ứng (được `datasets` gọi qua `PROJECT_ACCESS_PORT`). |
| `listMembers(projectId, q)` | Danh sách thành viên dự án kèm hồ sơ người dùng, lọc `role`/`search` và phân trang keyset cursor. |
| `addProjectMember(projectId, dto)` | Thêm thành viên vào dự án theo email với vai trò `member` hoặc `viewer` (mặc định `viewer`). |
| `updateProjectMemberRole(projectId, memberUserId, dto)` | Đổi vai trò thành viên (`member`/`viewer`) kèm `expectedVersion` bắt buộc; chặn đổi vai trò Owner. |
| `removeProjectMember(projectId, memberUserId)` | Xóa thành viên khỏi dự án (entity chặn xóa Project Owner). |
| `transferProjectOwner(projectId, actorUserId, dto)` | Nhượng quyền Project Owner cho thành viên dự án theo email kèm `expectedVersion` bắt buộc. |
| `resolveUserProjectRole(projectId, userId, workspaceRole?)` | Phân giải vai trò `'owner' \| 'member' \| 'viewer' \| null` của người dùng trên dự án. |
| `cascadeWorkspaceProjects(workspaceId)` | Xóa mềm toàn bộ dự án còn sống thuộc workspace vừa bị xóa (idempotent). |
| `handleEvent(eventType, payload)` | Điểm vào nhận envelope `WORKSPACE_DELETED` từ subscriber và kích hoạt `cascadeWorkspaceProjects`. |

## 5. Route đầy đủ ([`projects.controller.ts`](./projects.controller.ts) — 12 route, `@Controller()` bare)

| Phương thức | Đường dẫn đầy đủ | Bảo vệ | Mô tả |
|---|---|---|---|
| POST | `/api/v1/workspaces/:workspaceId/projects` | JWT + `WorkspaceScopePolicyLoader` (`Create`) | Tạo dự án mới trong workspace, hỗ trợ chỉ định `owner_id` (PROJ-01). |
| GET | `/api/v1/workspaces/:workspaceId/projects` | JWT + `WorkspaceScopePolicyLoader` (`Read`) | Danh sách dự án trong workspace, phân trang keyset cursor, lọc `status`/tìm kiếm/sắp xếp (PROJ-02). |
| GET | `/api/v1/projects` | JWT + `can(Read, 'Project')` | Danh sách dự án toàn hệ thống mà người dùng có quyền đọc, phân trang keyset cursor (PROJ-02b). |
| GET | `/api/v1/projects/:id` | JWT + `ProjectPolicyLoader` (`Read`) | Chi tiết dự án kèm `workspaceName`, cập nhật `lastAccessedAt` (PROJ-03). |
| PATCH | `/api/v1/projects/:id` | JWT + `ProjectPolicyLoader` (`Update`) | Cập nhật tên/mô tả dự án, hỗ trợ `expectedVersion` (PROJ-04). |
| DELETE | `/api/v1/projects/:id` | JWT + `ProjectPolicyLoader` (`Delete`) | Xóa mềm dự án và phát `PROJECT_DELETED` xuống `datasets` (PROJ-05, 204). |
| PUT | `/api/v1/projects/:id/snapshot` | JWT + `ProjectPolicyLoader` (`Execute`) | Chốt trạng thái dự án sang `completed`, bắt buộc `expectedVersion` (PROJ-12). |
| GET | `/api/v1/projects/:id/members` | JWT + `ProjectPolicyLoader` (`Read`) | Danh sách thành viên dự án, phân trang keyset cursor, tìm kiếm/lọc/sắp xếp (PROJ-09). |
| POST | `/api/v1/projects/:id/members` | JWT + `ProjectPolicyLoader` (`Update`) | Thêm thành viên vào dự án (`member` hoặc `viewer`, PROJ-09). |
| PATCH | `/api/v1/projects/:id/members/:userId` | JWT + `ProjectPolicyLoader` (`Update`) | Đổi vai trò thành viên dự án, bắt buộc `expectedVersion` (PROJ-10). |
| DELETE | `/api/v1/projects/:id/members/:userId` | JWT + `ProjectPolicyLoader` (`Update`) | Xóa thành viên khỏi dự án. |
| POST | `/api/v1/projects/:id/transfer-owner` | JWT + `ProjectPolicyLoader` (`Update`) | Nhượng quyền Project Owner, bắt buộc `expectedVersion` (PROJ-11). |

## 6. Bất biến và cấm kỵ

- Mỗi dự án luôn có đúng một Project Owner trong `members`; không thể xóa Project Owner hay đổi vai trò Owner qua `updateProjectMemberRole` — phải nhượng quyền qua `transferProjectOwner`.
- Một dự án gắn tối đa một dataset (`hasDataset`); trạng thái `not_started` / `in_progress` / `completed` luôn đồng bộ qua `setHasDataset` và `markCompleted` (chỉ dự án đang `in_progress` mới được chốt `completed`).
- Tên dự án chưa xóa mềm là duy nhất trong cùng một workspace; `owner_id` được chỉ định lúc tạo bắt buộc là thành viên của workspace.
- Khóa lạc quan (`expectedVersion`) bắt buộc tại `markCompleted`, `updateProjectMemberRole`, `transferProjectOwner` và tùy chọn tại `updateProject`; sai lệch `version` trả `409 CONFLICT`.
- Xóa trực tiếp dự án bắt buộc ghi `PROJECT_DELETED` vào outbox trong cùng transaction với `softDelete`.
- Module khác chỉ import qua [`index.ts`](./index.ts), không import sâu tệp nội bộ.

## 7. Test liên quan

`test/unit/projects/` (`project-entity.spec.ts`, `projects.spec.ts`), `test/unit/workflows/cascade-workspace-delete.spec.ts`, `test/unit/arch/open-09-strict-transaction.spec.ts`, `test/integration/` (`repositories-domain.spec.ts`, `cascade-delete.spec.ts`, `open09-transaction-rollback.spec.ts`), `test/e2e/workspace-project.e2e-spec.ts`, `test/e2e/security/authorization.e2e-spec.ts`.
