# Các Module Nghiệp Vụ — 13 Module (Thực Tế)

Backend có **13 module** trong `src/backend/src/modules/`. Mỗi module là một **ngữ cảnh giới hạn**, giao tiếp ra ngoài chỉ qua `index.ts` (hợp đồng công khai, kiểm chứng bởi `clean-architecture.spec.ts` và ESLint).

Kiến trúc: **Modular Monolith, mỗi module là một khối phẳng** — xem [ADR-0003](../../../../docs/adr/0003-all-simple-modular-monolith.md).

> Đặc tả kế hoạch (khác hiện thực) nằm ở `docs/modules/`. README ở đây mô tả **mã nguồn thật**.

---

## 1. Danh mục (đếm từ mã nguồn)

Số tệp không tính `*.spec.ts`. Cột service đếm method public của service nghiệp vụ chính; service phụ trợ mô tả trong README từng module.

| Module | Tệp `.ts` | Service chính (số method) | Controller | README |
|---|---:|---|---|---|
| `users` | 12 | `UsersService` 17 | 2 (`users`, `admin/users`), 5 route | [README](./users/README.md) |
| `auth` | 16 | `AuthService` 12 | 1 (`auth`), 13 route | [README](./auth/README.md) |
| `workspaces` | 13 | `WorkspacesService` 14 | 1, 10 route | [README](./workspaces/README.md) |
| `projects` | 16 | `ProjectsService` 18 | 1, 12 route | [README](./projects/README.md) |
| `datasets` | 20 | `DatasetsService` 9 | 1, 6 route | [README](./datasets/README.md) |
| `data-view` | 7 | `DataViewService` 4 | 1, 4 route | [README](./data-view/README.md) |
| `analysis` | 43 | `AnalysisService` 7, `AnalysisReportService` 5 | 3 (analysis, report, summary), 10 route | [README](./analysis/README.md) |
| `feedback` | 10 | `FeedbackService` 7 | 1, 7 route | [README](./feedback/README.md) |
| `issues` | 9 | `IssuesService` 9 | 1 (user + admin), 9 route | [README](./issues/README.md) |
| `notifications` | 11 | `NotificationsService` 6 | 1, 5 route | [README](./notifications/README.md) |
| `overview` | 5 | `OverviewService` 2 | 1, 2 route (chỉ đọc) | [README](./overview/README.md) |
| `realtime` | 8 | `RealtimeService` 4 | 0 (WebSocket) | [README](./realtime/README.md) |
| `audit` | 6 | `AuditService` 1 | 0 (chỉ ghi nối tiếp) | [README](./audit/README.md) |

Tổng: 176 tệp `.ts`, 83 route trong `modules/` (hợp đồng API 85 route, gồm 2 route health ở `app.controller.ts`).

---

## 2. Cấu trúc một module

Cả 13 module theo **Template Simple**: mọi tệp nằm phẳng ở gốc module, không có thư mục tầng (ngoại lệ duy nhất là `analysis/assets/` chứa font).

```text
<module>/
├── *.controller.ts          # HTTP + DTO (Zod); realtime dùng *.gateway.ts
├── *.service.ts             # nghiệp vụ
├── *.repository.ts          # truy vấn MongoDB
├── *.schema.ts, *.mapper.ts # Mongoose schema, đổi document <-> entity
├── *.types.ts               # entity, port, event, kiểu
├── *.util.ts / *.utils.ts   # hàm thuần / hàm dùng chung của service
├── *.loader.ts, *.adapter.ts, *.subscriber.ts, *.strategy.ts   # nếu cần
├── <module>.module.ts       # nối DI
└── index.ts                 # hợp đồng công khai
```

- Trong module: controller → service → repository (service gọi repository qua port).
- Giữa các module: chỉ qua `index.ts` (và `*.module.ts` để nối DI), không phụ thuộc vòng.

---

## 3. Quy tắc phụ thuộc (kiểm chứng tự động)

Tầng suy từ **hậu tố tên tệp** (`test/helpers/resolve-import.ts`): `*.types|util.ts` = domain; `*.service|loader|subscriber|utils.ts` = application; `*.repository|schema|mapper|adapter|strategy.ts` = infrastructure (trừ `*-email.mapper.ts`).

| Mã | Quy tắc | Kiểm chứng |
|---|---|---|
| CA1 | domain không import application, infrastructure hay framework | `clean-architecture.spec.ts` + ESLint |
| CA2 | application không import infrastructure hay thư viện hạ tầng | `clean-architecture.spec.ts` + ESLint |
| CA3 | infrastructure không chạm domain/application của module khác | `clean-architecture.spec.ts` |
| CA4 | domain không import domain của module khác | `clean-architecture.spec.ts` |
| CA5 | `shared` không import từ `modules/` | `clean-architecture.spec.ts` + ESLint (cảnh báo) |
| CA6 | Không import schema Mongoose của module khác | `clean-architecture.spec.ts` |
| CA7 | application không import thẳng tệp service của module khác | `clean-architecture.spec.ts` |
| CA8 / MM2 | Import chéo module phải qua `index.ts` hoặc `*.module.ts` | `clean-architecture.spec.ts` + ESLint |
| CA9 | Đồ thị module không có chu trình | `clean-architecture.spec.ts` |
| CA10 | Không phụ thuộc SDK AI bên ngoài | `clean-architecture.spec.ts` |
| CA11 | domain chỉ import phần thuần của `shared/` | `clean-architecture.spec.ts` |
| CA20 / MM6 | application, service không dùng HttpException / HttpStatus | `clean-architecture.spec.ts`, `modular-monolith.spec.ts` |
| MM5 | Module phẳng (trừ `assets/`), đúng một `*.module.ts` ở gốc | `modular-monolith.spec.ts` |
| OPEN-09 | Mọi lệnh ghi MongoDB phải mang session (ngoại lệ có đánh dấu) | `mongo-session-arch.spec.ts` |

Các spec nằm ở `test/unit/arch/`.

**Giới hạn hiện tại:** một số module vẫn ghi qua repository port của module khác: `auth → users`, `feedback → analysis`, `issues → notifications`, `notifications → users`.

---

## 4. Phân quyền 3 tầng (thực tế)

| Tầng | Module sở hữu | Vai trò |
|---|---|---|
| Hệ thống | `users`, `auth` | `admin`, `analyst` |
| Workspace | `workspaces` | `owner`, `member` |
| Project | `projects` | `owner`, `member`, `viewer` |

Quy tắc suy ra: `owner` workspace → `owner` mọi project trong workspace; `member` workspace lấy đúng vai trò ghi trong `project.members`, nếu không có → `viewer`. Hai cổng ngữ cảnh (`WORKSPACE_CONTEXT_PORT`, `PROJECT_CONTEXT_PORT` trong `shared/application/ports/`) hiện thực ở `workspaces/workspace-context.adapter.ts` và `projects/project-context.adapter.ts` — chịu lỗi (lỗi truy vấn trả rỗng, không chặn oan).

---

## 5. Phụ thuộc giữa các module

Theo import thật (`from '../<module>'`), mũi tên đọc là "dùng":

```text
users, audit    -> (không dùng module nào)
auth            -> users
workspaces      -> users
projects        -> users, workspaces
realtime        -> users, workspaces, projects
notifications   -> users, realtime
issues          -> users, notifications, realtime, audit
datasets        -> projects, workspaces, audit
data-view       -> datasets
overview        -> projects, workspaces
analysis        -> datasets, projects, users, notifications, realtime, audit
feedback        -> analysis, projects, workspaces, users, realtime, audit
```
