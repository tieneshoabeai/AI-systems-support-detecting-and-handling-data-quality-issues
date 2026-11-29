# NỀN TẢNG FULL-STACK QUẢN LÝ & GIÁM SÁT CHẤT LƯỢNG DỮ LIỆU CÓ AI HỖ TRỢ
### (AI Systems Support Detecting and Handling Data Quality Issues)

[![TypeScript](https://img.shields.io/badge/TypeScript-6.0.2_Strict-blue.svg)](https://www.typescriptlang.org/)
[![NestJS](https://img.shields.io/badge/Backend-NestJS_11-red.svg)](https://nestjs.com/)
[![Node](https://img.shields.io/badge/Node-22.22.3_LTS-green.svg)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11.3.0-orange.svg)](https://pnpm.io/)

---

## 1. Định vị & Tuyên ngôn Giá trị

Trong kỷ nguyên Trí tuệ Nhân tạo và Ra quyết định dựa trên Dữ liệu, vấn đề **Dữ liệu rác vào - Kết quả rác ra** (Garbage In, Garbage Out) là rào cản lớn nhất của mọi kỹ sư và chuyên viên phân tích dữ liệu.

Hệ thống này giải quyết bài toán đó bằng 5 nguyên tắc thiết kế cốt lõi:

1. **Tiếp nhận Dữ liệu Chỉ-Đọc** - Streaming Ingestion `.csv` duy nhất, mức tiêu thụ RAM ≤ 20 MB; dữ liệu bất biến. Hệ thống **không sửa, xoá hay thay đổi** bất kỳ dòng/ô nào của dataset gốc.
2. **Khám phá & Thống kê Tốc độ cao** - Lưới dữ liệu ảo (Virtual Grid) phân trang con trỏ Keyset ≤ 50 ms cho hàng triệu dòng. Không `offset`, không `countDocuments`.
3. **AI Cục bộ** - Mô hình ngôn ngữ lớn chạy **nội bộ** qua `vLLM`/`Ollama`, **không** gọi API bên ngoài. 5 mô hình ứng viên đã benchmark trên 9 chỉ số chất lượng, trong đó 4 mô hình chạy đủ 20 mẫu; `gemma3:12b` (`M2`) bị loại vì 0/20 lượt thành công (nguồn `docs/test-reports`).
4. **Vòng lặp Người dùng - AI (Human-in-the-Loop)** - Mỗi kết quả AI có khối đánh giá để người dùng nhận xét; phản hồi lưu bất biến và được dùng để **AI học lại** qua RAG few-shot động.
5. **Sự kiện & Realtime** - **Kafka** làm event bus + hàng đợi nền (có dead-letter queue); **Socket.IO** đẩy thông báo và tiến độ tới client.

> **Lưu ý phạm vi dự án:** đây là **đồ án môn học** (đại học UTH), không phải hệ thống production. Thông tin trong README phản ánh đúng trạng thái mã nguồn hiện tại, không phải cam kết SLA vận hành.

---

## 2. Bức tranh Tổng quan Kiến trúc Toàn diện

Hệ thống được thiết kế theo mô hình **Modular Monolith** phân tầng rõ ràng, kết hợp lưu trữ đa mô hình (Polyglot Persistence) và phân tách giao dịch bất đồng bộ qua **Transactional Outbox Pattern**. Backend gồm 13 module phẳng, chỉ gọi nhau qua `index.ts` (xem `docs/adr/0003-all-simple-modular-monolith.md`).

## 3. Cấu trúc Thư mục & Bản đồ Kiến trúc

```text
.
├── src/
│   ├── backend/                   # NestJS API & worker
│   │   ├── src/
│   │   │   ├── main.ts            # Bootstrap HTTP server + Swagger + helmet + CORS
│   │   │   ├── worker.ts          # Bootstrap tiến trình worker (outbox + AI + report)
│   │   │   ├── app.module.ts      # Root module: 13 module nghiệp vụ + hạ tầng
│   │   │   ├── app.controller.ts  # Health check (/health, /health/ready)
│   │   │   ├── modules/           # 13 mô-đun nghiệp vụ
│   │   │   │   ├── users/         # Tài khoản, phiên đăng nhập, quản trị
│   │   │   │   ├── auth/          # JWT, refresh, Google OAuth 2.0, đặt lại mật khẩu
│   │   │   │   ├── workspaces/    # Không gian làm việc + vai trò thành viên
│   │   │   │   ├── projects/      # Dự án + thành viên + snapshot + chuyển chủ sở hữu
│   │   │   │   ├── datasets/      # Tải lên CSV, schema, dòng dữ liệu, xoá dây chuyền
│   │   │   │   ├── data-view/     # Lưới ảo: records, query, stats, charts
│   │   │   │   ├── analysis/      # Phân tích DQ, AI job, báo cáo PDF, bản tóm tắt
│   │   │   │   ├── feedback/      # Phản hồi người dùng + chỉ số chất lượng AI
│   │   │   │   ├── issues/        # Báo cáo lỗi + tệp đính kèm + quản trị
│   │   │   │   ├── notifications/ # Thông báo + tùy chọn người dùng
│   │   │   │   ├── overview/      # Tổng quan workspace
│   │   │   │   ├── realtime/      # Socket.IO gateway + transport port
│   │   │   │   └── audit/         # Nhật ký kiểm toán (append-only)
│   │   │   └── shared/            # Lớp cross-cutting: domain / application / infrastructure / interfaces
│   │   ├── test/                  # Kiểm thử backend: unit (kèm arch), integration, e2e, e2e-live, k6, benchmark
│   │   ├── scripts/               # Kịch bản vận hành, kiểm thử kiến trúc, benchmark
│   │   ├── deploy/                # Dockerfile, docker-compose.dev.yml, docker-compose.test.yml, docker-compose.e2e.yml
│   │   └── package.json
│   └── frontend/                  # React 19 + TypeScript + Vite + Three.js
│       ├── src/                   # Mã nguồn UI, hooks, services, IndexedDB, graphics 3D, __tests__ (Vitest)
│       ├── tests/                 # Kiểm thử Playwright (e2e/) và hiệu năng (performance/)
│       ├── public/                # Tài nguyên tĩnh
│       ├── specs/                 # Kế hoạch kiểm thử
│       ├── vite.config.ts
│       └── package.json
├── docs/
│   ├── adr/                       # Quyết định kiến trúc (ADR-0002, ADR-0003)
│   ├── api/                       # Tài liệu luồng API (login_workflow.md)
│   ├── archive/                   # Tài liệu cũ, chỉ để tra lịch sử
│   ├── frontend/                  # Đánh giá chất lượng & kế hoạch cải tiến frontend
│   ├── frontend-handover/         # Bàn giao API & realtime cho nhóm frontend
│   ├── guides/                    # Hướng dẫn Cloudflare Tunnel
│   ├── modules/                   # Đặc tả kế hoạch theo mô-đun
│   ├── prompt/                    # Kịch bản & slide thuyết trình luồng hệ thống
│   ├── prompting/                 # Nhật ký sử dụng AI (log/)
│   ├── refactor/                  # Kế hoạch & nhật ký tái cấu trúc
│   ├── report/                    # Báo cáo kiến trúc, schema MongoDB, công nghệ & nghiệm thu UI 2D
│   ├── restructures/              # Tài liệu kiến trúc & hợp đồng API (7_api_contracts_v8.md, ...)
│   └── test-reports/              # Báo cáo kiểm thử 9 tầng & kết quả benchmark mô hình AI
└── README.md
```
## 4. Công nghệ & Thư viện Sử Dụng

| Lớp | Công nghệ | Phiên bản | Vai trò |
|---|---|---|---|
| Ngôn ngữ | TypeScript | 6.0.2 | Strict mode, Zero-Any policy |
| Framework | NestJS | 11.x | DI, module, guard, interceptor, pipe |
| Runtime | Node.js | 22.22.3 LTS | API server + worker process |
| Quản lý gói | pnpm | 11.3.0 | Workspace, cài đặt nhanh |
| Validation | Zod | 3.23.x | Validate DTO tại biên, sinh lỗi 400 có cấu trúc |
| Phân quyền | CASL (@casl/ability) | 7.x | ABAC 2 tầng: static + dynamic instance check |
| NoSQL | Mongoose | 9.x | MongoDB driver + schema mapping |
| Object Storage | AWS SDK v3 (S3) | - | Cloudflare R2, fallback local `storage/` |
| Realtime | Socket.IO | 4.8.x | WebSocket gateway, phòng theo user/project/analysis |
| Event Bus | KafkaJS | 2.2.x | Kafka broker + consumer (tuỳ chọn) |
| Realtime scale-out | ioredis | 6.x | Redis cho Socket.IO adapter (tuỳ chọn) |
| Auth | Passport JWT + bcrypt | - | Access/refresh token, hash mật khẩu |
| Báo cáo | PDFKit | 0.20.x | Sinh báo cáo PDF kết quả phân tích |
| Test | Jest | 30.x | Unit, arch, integration, e2e |
| Lint | ESLint | 10.x | Flat config, `--max-warnings 0` |
| Docs | Swagger (@nestjs/swagger) | 11.x | OpenAPI tại `/api/v1/docs` |
## 5. Ràng buộc Chất lượng & Tiêu chuẩn Bất biến

### 5.1 Cấu trúc Module phẳng (ADR-0003)

Theo `docs/adr/0003-all-simple-modular-monolith.md` và `src/backend/src/modules/README.md`, cả 13 module nghiệp vụ đều tổ chức **phẳng ở gốc module** (không chia thư mục tầng, ngoại lệ duy nhất là `analysis/assets/` chứa font; không còn `commands/`, `queries/` hay `handler`, mọi use case nằm trong method của `service`):

```text
modules/<ten>/
├── *.controller.ts            # HTTP + DTO (Zod); realtime dùng *.gateway.ts
├── *.service.ts               # Xử lý nghiệp vụ (use case)
├── *.repository.ts            # Truy vấn MongoDB (qua Symbol port)
├── *.schema.ts, *.mapper.ts   # Mongoose schema, ánh xạ document <-> entity
├── *.types.ts                 # Entity, port, event, kiểu nghiệp vụ
├── *.util.ts / *.utils.ts     # Hàm thuần / hàm dùng chung cho service
├── *.loader.ts, *.adapter.ts, *.subscriber.ts, *.strategy.ts  # Thành phần phụ trợ (nếu cần)
├── <ten>.module.ts            # Khai báo và nối DI
└── index.ts                   # Hợp đồng công khai duy nhất ra ngoài module
```

**Luật phụ thuộc (suy tầng từ hậu tố tệp qua `src/backend/test/helpers/resolve-import.ts`):**

- Phân tầng theo hậu tố: `*.types.ts`, `*.util.ts` = `domain`; `*.service.ts`, `*.loader.ts`, `*.subscriber.ts`, `*.utils.ts` = `application`; `*.repository.ts`, `*.schema.ts`, `*.mapper.ts` (trừ `*-email.mapper.ts`), `*.adapter.ts`, `*.strategy.ts` = `infrastructure`; `*.controller.ts`, `*.module.ts`, `index.ts` = gốc module.
- Nội bộ module: `controller` → `service` → `repository` (gọi qua port). `domain` không import `application`, `infrastructure`, framework hay module khác (CA1, CA4, CA11); `application` không import `infrastructure`, thư viện hạ tầng hay `HttpException`/`HttpStatus` (CA2, CA20/MM6).
- Liên module & `shared`: `shared/` không import từ `modules/` (CA5); import chéo module chỉ đi qua `index.ts` hoặc `*.module.ts`, cấm chạm thẳng schema/service của module khác và cấm chu trình phụ thuộc (CA3, CA6, CA7, CA8/MM2, CA9).
- Ràng buộc khác: không dùng SDK AI bên ngoài (CA10); mỗi module là một khối phẳng có đúng một `*.module.ts` ở gốc (MM5); mọi thao tác ghi MongoDB phải mang session giao dịch (OPEN-09).

Các quy tắc này được kiểm chứng tự động bởi ESLint và các tệp spec trong `src/backend/test/unit/arch/` (`clean-architecture.spec.ts`, `modular-monolith.spec.ts`, `mongo-session-arch.spec.ts`).

### 5.2 Zero-Any Policy

- Bật `strict`, `noImplicitAny`, `noImplicitOverride`, `useUnknownInCatchVariables`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`.
- Mọi giá trị `unknown` từ framework đều được **thu hẹp kiểu** qua type guard tường minh trước khi dùng.
- `any` bị cấm trong `domain`; ESLint config chặn theo rule `@typescript-eslint/no-explicit-any`.
### 5.3 Phân quyền CASL ABAC 2 tầng

Hệ thống phân quyền theo **Attribute-Based Access Control** với hai tầng kiểm tra, cả hai đều do `PoliciesGuard` thực thi:

**Tầng 1 - Static check:** so khớp tên subject (`Workspace`, `Project`, `Dataset`...) với hành động (`read`, `create`, `update`, `delete`, `execute`, `export`).

**Tầng 2 - Dynamic check:** nạp resource thật qua `@PolicyResource(...)` + policy loader, sau đó kiểm tra **instance attribute** (`workspace_id`, `owner_id`...). Lớp này chính là lá chắn **IDOR** - người dùng không thể đổi `:id` trong URL để truy cập tài nguyên của người khác.

**Mô hình 3 tầng vai trò:**

| Tầng | Vai trò | Quyền |
|---|---|---|
| Hệ thống | `admin` / `analyst` | `admin` toàn quyền quản trị |
| Workspace | `owner` / `member` | WS-OWNER toàn quyền trên mọi project của workspace |
| Project | `owner` / `member` / `viewer` | PROJ-MEMBER ghi được; PROJ-VIEWER chỉ đọc |

Quy tắc suy ra vai trò project: WS-OWNER → PROJ-OWNER; có mặt trong `project.members` → lấy đúng vai trò ghi trong DB; WS-MEMBER mặc định → PROJ-VIEWER.

Hai **Context Port** giải quyết phần còn thiếu của mô hình này:

- `WORKSPACE_CONTEXT_PORT` - resolve vai trò workspace của user theo request.
- `PROJECT_CONTEXT_PORT` - resolve vai trò project của user theo request.

Cả hai adapter đều **fail-safe**: lỗi truy vấn trả về tập rỗng thay vì ném, để sự cố hạ tầng không chặn oan người dùng hợp lệ.

### 5.4 Giao dịch & Bất biến dữ liệu

- Dữ liệu dataset là **append-only**: chỉ ghi 1 lần lúc import, không có `deleted_at` / `version_number` trên `dataset_record`.
- Các thao tác xoá dùng **cascade** qua domain event (`cascade-project-datasets`, `cascade-dataset-event`), có bọc transaction MongoDB.
- Mọi entity có `deleted_at` cho **soft delete**; truy vấn mặc định luôn lọc `deleted_at: null`.
- Chỉ số unique là **partial index** (`deleted_at: null`) nên email đã xoá mềm vẫn có thể đăng ký lại.
## 6. Kiến trúc Sự kiện & Xử lý Bất đồng bộ

### 6.1 Transactional Outbox

Ghi dữ liệu nghiệp vụ và ghi event phải là **một giao dịch duy nhất**:

```text
Handler -> ghi entity + ghi outbox_events (cùng session) -> COMMIT
                                                        |
                                        OutboxRelayService (30s)
                                                        |
                                              EventPublisherPort
                                          /                  \
                              InProcessEventPublisher    KafkaEventPublisher
                              (mặc định, dev)            (khi có KAFKA_BROKERS)
```

`HybridEventPublisher` tự chọn theo biến môi trường: có `KAFKA_BROKERS` → Kafka, không có → in-process. Nhờ vậy hệ thống chạy được ở máy dev chỉ với MongoDB, nhưng vẫn dùng được Kafka ở môi trường đầy đủ mà không sửa code.

### 6.2 Inbox - Idempotency at-least-once

`InboxService` theo dõi cặp `(consumer_name, event_id)` kèm lease. Mỗi lần nhận event:

1. Thử **claim** lease cho cặp khoá đó.
2. Nếu đã xử lý → **bỏ qua** (idempotent).
3. Nếu lease còn hiệu lực của consumer khác → **bỏ qua** (đang xử lý).
4. Nếu mới → xử lý, sau đó đánh dấu `processed`.

### 6.3 Worker tách riêng

| Tiến trình | Lệnh | Vai trò |
|---|---|---|
| API | `pnpm start:prod` | Chỉ phục vụ HTTP, **không** chạy outbox relay |
| Worker | `pnpm start:worker` | Outbox relay + AI worker + report worker |

Biến `WORKER_MODE` điều khiển: `api` (chỉ HTTP) hoặc `all` (mặc định, chạy cả hai trong một tiến trình).

### 6.4 Guard tài nguyên máy (chống OOM)

`SystemResourceGuardAdapter` đọc `/proc/meminfo` và RSS của tiến trình. Khi RAM hệ thống thấp hơn `AI_MIN_RAM_GB` (mặc định 4 GB) hoặc vượt quá `AI_RAM_GUARD_PERCENT` (mặc định 90%), worker **từ chối nhận** job AI mới cho tới khi tài nguyên ổn định.

Song song, `ANALYSIS_MAX_ROWS` (mặc định 50 000) giới hạn số dòng tối đa cho phép phân tích đồng bộ, và `src/backend/src/modules/analysis/analysis.service.ts` **đơn giản hoá bản sao trung gian** (dùng chung tham chiếu `values` giữa `rows` và `rowWrappers`) để giảm đỉnh RAM.

### 6.5 RAG few-shot động

Mỗi phản hồi người dùng về một finding được lưu bất biến. `rag-few-shot.util.ts` lọc theo `trust_score` và `max_age_days`, chuẩn hoá, loại bỏ định danh (`stripIdentifiers`), rồi chọn `top_k` ví dụ để chèn vào prompt của lần chạy sau. Đây là cơ chế **AI học lại từ người dùng** mà không cần huấn luyện lại mô hình.
## 7. Bảng API Tổng quan

Base URL: `/api/v1` (riêng `/health` và `/health/ready` nằm ở gốc). Toàn bộ **85 route** khớp 1-1 với hợp đồng `docs/restructures/7_api_contracts_v8.md` (kiểm chứng bằng `pnpm arch:api-coverage`).

| Nhóm | Route | Mô tả |
|---|---|---|
| Health | `GET /health`, `GET /health/ready` | Kiểm tra sống & sẵn sàng |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Vòng đời phiên đăng nhập |
| Auth | `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/change-password` | Quản lý mật khẩu |
| Auth | `GET /auth/google`, `GET /auth/google/callback` | Đăng nhập Google OAuth 2.0 |
| Auth | `GET /auth/sessions`, `GET /auth/sessions/me`, `GET /auth/sessions/:id`, `DELETE /auth/sessions/:id` | Quản lý phiên |
| Users | `GET /users/me`, `PATCH /users/me`, `DELETE /users/me` | Hồ sơ cá nhân, xoá mềm |
| Users | `GET /admin/users`, `GET /admin/users/:id` | Quản trị tài khoản (admin) |
| Workspaces | `POST/GET /workspaces`, `GET/PATCH/DELETE /workspaces/:id` | CRUD không gian làm việc |
| Workspaces | `GET/POST /workspaces/:id/members`, `DELETE /workspaces/:id/members/:userId` | Thành viên workspace |
| Workspaces | `POST /workspaces/:id/transfer-owner`, `POST /workspaces/:id/leave` | Chuyển quyền sở hữu, rời workspace |
| Projects | `POST/GET /workspaces/:workspaceId/projects` | Tạo & liệt kê project |
| Projects | `GET/PATCH/DELETE /projects/:id` | CRUD project |
| Projects | `GET/POST /projects/:id/members`, `PATCH/DELETE /projects/:id/members/:userId` | Thành viên project |
| Projects | `PUT /projects/:id/snapshot`, `POST /projects/:id/transfer-owner` | Snapshot & chuyển owner |
| Projects | `GET /projects` | Liệt kê project theo vai trò |
| Datasets | `POST /projects/:projectId/datasets/upload` | Upload CSV (multipart) |
| Datasets | `GET /projects/:projectId/datasets`, `GET /datasets/:id`, `DELETE /datasets/:id` | Quản lý dataset |
| Datasets | `GET /datasets/:id/file`, `GET /datasets/:id/schema` | Tải file gốc & schema |
| Data View | `GET /datasets/:datasetId/records` | Lưới ảo, phân trang keyset |
| Data View | `POST /datasets/:datasetId/records/query` | Truy vấn lọc/sắp xếp |
| Data View | `GET /datasets/:datasetId/columns/:columnKey/stats` | Thống kê cột |
| Data View | `GET /datasets/:datasetId/charts` | Dữ liệu biểu đồ (histogram/boxPlot/categoryTopN) |
| Analysis | `POST /projects/:projectId/analysis` | Chạy phân tích chất lượng dữ liệu |
| Analysis | `GET /projects/:projectId/analysis/result`, `GET /analysis/jobs/:jobId` | Đọc kết quả / trạng thái job |
| Analysis | `GET /analyses/:analysisRunId/evidence-samples` | Xem chi tiết lỗi từng ô (giá trị đã che) |
| Analysis | `POST /analysis/jobs/:jobId/retry`, `POST /analysis/jobs/:jobId/result` | Thử lại & nạp kết quả AI |
| Report | `POST /projects/:projectId/report`, `GET /projects/:projectId/report/:reportId/file` | Yêu cầu & tải báo cáo PDF |
| Summary | `POST /projects/:projectId/summary`, `GET /projects/:projectId/summary` | Tổng kết kết quả |
| Feedback | `POST /analyses/:analysisId/findings/:findingId/feedback` | Phản hồi cho một finding |
| Feedback | `POST /analyses/:analysisId/feedback`, `GET /analyses/:analysisId/feedback` | Phản hồi cho cả lần chạy |
| Feedback | `GET /analyses/:analysisId/findings/:findingId/feedback` | Đọc phản hồi của finding |
| Feedback | `PATCH /feedback/:id`, `DELETE /feedback/:id` | Sửa / xoá phản hồi của tôi |
| Feedback | `GET /projects/:projectId/ai-quality-metrics` | Chỉ số chất lượng AI |
| Issues | `POST /issues`, `GET /issues`, `GET /issues/:id`, `PATCH /issues/:id` | Báo cáo lỗi của tôi |
| Issues | `POST /issues/:id/attachments`, `GET /issues/:id/attachments/:attachmentId` | Tệp đính kèm |
| Issues | `GET /admin/issues`, `GET /admin/issues/:id`, `PATCH /admin/issues/:id/status` | Quản trị issue (admin) |
| Notifications | `GET /notifications`, `GET /notifications/:id`, `GET /notifications/unread-count` | Hộp thư |
| Notifications | `PATCH /notifications/:id/read`, `PATCH /users/me/notification-preferences` | Đánh dấu đã đọc, tuỳ chọn |
| Overview | `GET /overview/workspaces`, `GET /workspaces/:id/overview` | Tổng quan |

Chi tiết request/response: `docs/frontend-handover/01-api-contract.md` và `docs/frontend-handover/README.md`.
## 8. Hướng dẫn Cài đặt & Chạy

### 8.1 Yêu cầu môi trường

| Thành phần | Phiên bản | Bắt buộc |
|---|---|---|
| Node.js | 22.22.2 trở lên (frontend yêu cầu `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0`) | Có |
| pnpm | 11.x (`pnpm@11.3.0`) | Có (backend) |
| Yarn | 1.22.22 | Có (frontend) |
| MongoDB | 7.x / Atlas | Có |
| Redis | 7.x | Tuỳ chọn (chỉ dùng cho Socket.IO adapter tại `src/backend/src/shared/infrastructure/adapters/redis-io.adapter.ts`, không có Redis thì fallback về memory một instance) |
| Kafka | 3.x | Tuỳ chọn (mặc định dùng in-process) |
| Cloudflare R2 | - | Tuỳ chọn (mặc định lưu local `storage/`) |

### 8.2 Cài đặt

**Backend:**

```bash
cd src/backend
pnpm install
cp .env.example .env
# Chỉnh .env: MONGODB_URI, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
```

Theo `src/backend/src/shared/infrastructure/config/env.validation.ts`, `MONGODB_URI` bắt buộc khác rỗng; `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET` phải có độ dài **tối thiểu 16 ký tự**. `DATA_ENCRYPTION_KEY` hiện không được code sử dụng (tuỳ chọn).

**Frontend:**

```bash
cd src/frontend
yarn install --frozen-lockfile
```

Tạo tệp `.env` (hoặc `.env.local`) trong `src/frontend` theo quy tắc kiểm tra của `src/frontend/src/configs/api.config.ts`:

- `VITE_API_BASE_URL` *(bắt buộc)*: chỉ chứa địa chỉ server HTTP/HTTPS (origin, không chứa đường dẫn con, thông tin đăng nhập, query, hash hay `docs`/`docs-json`), ví dụ `http://localhost:3000`. Nếu frontend chạy qua HTTPS thì `VITE_API_BASE_URL` cũng phải dùng HTTPS để tránh bị trình duyệt chặn mixed content.
- `VITE_API_PREFIX` *(bắt buộc)*: tiền tố đường dẫn API (chỉ gồm chữ, số, `_`, `-` phân tách bởi `/`), ví dụ `api/v1`.
- `VITE_API_ENVIRONMENT_ID` *(tuỳ chọn)*: định danh môi trường dữ liệu cục bộ (`environment:<id>`), chỉ gồm chữ, số, `.`, `_`, `-` (tối đa 64 ký tự); mặc định là `qa-main` ở dev và `production` khi build.

### 8.3 Chạy hạ tầng phụ trợ

```bash
# Từ src/backend — Docker Compose cho dev
docker compose -f deploy/docker-compose.dev.yml up -d

# MongoDB + Redis cho test
pnpm test:infra:up
```

### 8.4 Chạy ứng dụng

**Backend (`src/backend`):**

```bash
pnpm start:dev      # API ở chế độ watch, cổng 3000
pnpm start:worker   # Tiến trình worker (outbox + AI + report)
pnpm start:prod     # API production (cần chạy pnpm build trước)
```

**Frontend (`src/frontend`):**

```bash
yarn dev            # Vite dev server ở cổng 5173
```

Theo `src/frontend/vite.config.ts`, khi chạy `yarn dev`:
- Nếu có chứng chỉ tại `certs/localhost-key.pem` và `certs/localhost.pem` (tạo bằng `yarn dev:cert` hoặc cấu hình qua `DEV_HTTPS_KEY` / `DEV_HTTPS_CERT`), Vite bật **HTTPS** tại `https://localhost:5173` (`strictPort: true`).
- Nếu chưa có chứng chỉ hoặc đặt `DEV_HTTPS=false` (`DEV_HTTPS=false yarn dev`), Vite chạy **HTTP** tại `http://localhost:5173`.
- `CORS_ORIGIN` ở backend phải trùng với origin của frontend (ví dụ `http://localhost:5173` hoặc `https://localhost:5173`).

Điểm truy cập mặc định:
- Swagger: `http://localhost:3000/api/v1/docs`
- Health: `http://localhost:3000/health` (không có tiền tố `/api/v1`; kèm `http://localhost:3000/health/ready`)

### 8.5 Biến môi trường quan trọng

Kiểm tra lúc khởi động tại `src/backend/src/shared/infrastructure/config/env.validation.ts`:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `3000` | Cổng HTTP |
| `API_PREFIX` | `api/v1` | Tiền tố route |
| `CORS_ORIGIN` | `http://localhost:5173` | Origin cho phép qua CORS (phải trùng origin của frontend) |
| `MONGODB_URI` | *(bắt buộc)* | Chuỗi kết nối MongoDB |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | *(bắt buộc, ≥ 16 ký tự)* | Khoá ký token |
| `JWT_ACCESS_EXPIRATION` | `15m` | Hạn access token |
| `JWT_REFRESH_EXPIRATION` | `7d` | Hạn refresh token |
| `JWT_REFRESH_REMEMBER_EXPIRATION` | `30d` | Hạn khi chọn ghi nhớ đăng nhập |
| `DATA_ENCRYPTION_KEY` | *(tuỳ chọn)* | Hiện không được code sử dụng |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | *(tuỳ chọn)* | Tạo admin 1 lần lúc khởi động (`ADMIN_PASSWORD` ≥ 8 ký tự, OPEN-01) |
| `REDIS_URL` | `redis://localhost:6379` | Kết nối Redis (chỉ dùng cho Socket.IO adapter tại `src/backend/src/shared/infrastructure/adapters/redis-io.adapter.ts`, không có Redis thì fallback về memory một instance) |
| `WORKER_MODE` | `all` | `api`, `worker` hoặc `all` |
| `OUTBOX_RELAY_ENABLED` | `true` | Bật/tắt outbox relay |
| `KAFKA_BROKERS` | rỗng | Rỗng → in-process; có giá trị → Kafka |
| `AI_MIN_RAM_GB` | `4` | Ngưỡng RAM tối thiểu để nhận job AI |
| `AI_RAM_GUARD_PERCENT` | `90` | Ngưỡng % RAM để dừng nhận job AI |
| `ANALYSIS_MAX_ROWS` | `50000` | Số dòng tối đa cho phép phân tích đồng bộ |
| `S3_ENDPOINT` / `S3_BUCKET_NAME` | *(tuỳ chọn)* / `data-quality-storage` | Cloudflare R2 / S3; để trống `S3_ENDPOINT` → lưu local `storage/` |

Chi tiết mẫu biến môi trường backend: `src/backend/.env.example`.
## 9. Hướng dẫn Kiểm thử

### 9.1 Các lệnh

**Backend (`src/backend`):**

```bash
# Kiểm thử mặc định (unit + arch, bỏ qua integration)
pnpm test

# Unit test thuần
pnpm test:unit

# Kiểm thử kiến trúc (Zero-Any, guard, Zod-OpenAPI, phụ thuộc CA, API coverage)
pnpm test:arch

# Tích hợp (cần MongoDB replica set + Redis + MinIO)
pnpm test:infra:up
pnpm test:integration

# E2E
pnpm test:e2e

# Toàn bộ
pnpm test:all

# Báo cáo độ phủ
pnpm test:cov
```

**Frontend (`src/frontend`):**

```bash
# Kiểm thử đơn vị & component bằng Vitest
yarn test
```

### 9.2 Kết quả hiện tại (đo 30/11/2026)

| Hạng mục | Lệnh | Kết quả | Ghi chú |
|---|---|---|---|
| Backend unit + arch | `pnpm test` | **1 304 / 1 304** | 86 suite |
| Backend E2E | `pnpm test:e2e` | **120 / 120** | 14 suite |
| Backend integration | `pnpm test:integration` | **198 / 198** | Lần đo trước ngày 30/11, cần hạ tầng |
| Frontend | `yarn test` | **956 / 960** | 86 tệp; 4 ca `model-fingerprint.test.ts` so hình 3D với mẫu cũ chưa đạt |

### 9.3 Vì sao tách integration riêng?

`pnpm test` **cố ý loại** thư mục `test/integration/` qua `testPathIgnorePatterns`. Lý do: các test integration dùng chung một database MongoDB test; nếu chạy song song nhiều worker sẽ tranh chấp khi xoá collection. `pnpm test:integration` chạy riêng với `--runInBand` và timeout riêng.

### 9.4 Kiểm thử kiến trúc tự động

| Lệnh | Kiểm tra |
|---|---|
| `pnpm test:arch` | Zero-Any, độ phủ guard, Zod-OpenAPI, quy tắc phụ thuộc CA, API coverage 1-1 |
| `pnpm arch:cross-imports` | Liệt kê import chéo giữa các module |
| `pnpm arch:api-coverage` | Hợp đồng §3.13 khớp mã nguồn (85/85) |
| `pnpm arch:baseline` | Cập nhật baseline kiến trúc (`test/fixtures/arch-baseline.json`) |
| `pnpm lint:ci` | ESLint `--max-warnings 0` |
| `pnpm type-check` | TypeScript không lỗi |

## 10. Benchmark & Hiệu năng

Kết quả đầy đủ nằm ở `docs/test-reports/`.

### 10.1 Benchmark mô hình AI

5 mô hình ứng viên (lượng tử `Q4_K_M`, khai báo tại `src/backend/scripts/benchmark/models.ts`) được đánh giá trên 9 chỉ số chất lượng, trong đó 4 mô hình chạy đủ 20 mẫu; `gemma3:12b` (`M2`) bị loại vì 0/20 lượt thành công (nguồn `docs/test-reports`):

| Mã | Mô hình | Quy mô | Ghi chú |
|---|---|---|---|
| `M1` | `qwen3:14b` | 14B | Ứng viên chính của hướng A (bật/tắt thinking mode) |
| `M2` | `gemma3:12b` | 12B | Gemma-3-12B-IT, import từ GGUF HuggingFace; bị loại vì 0/20 lượt thành công |
| `M3` | `qwen3:8b` | 8B | Nhẹ nhất trong họ Qwen3 |
| `M4` | `llama3.1:8b` | 8B | Họ khác tokenizer — kiểm tra chi phí chuyển đổi token |
| `M5` | `mistral:7b` | 7B | Nhẹ nhất, làm mốc sàn về chi phí tài nguyên |

### 10.2 Lệnh benchmark

```bash
pnpm bench:models      # Chạy benchmark mô hình
pnpm bench:gold       # Benchmark trên bộ dữ liệu vàng
pnpm bench:stats      # Thống kê kết quả
pnpm bench:pareto     # Phân tích đường Pareto hiệu năng/chi phí
pnpm test:perf        # Đo độ trễ API
pnpm test:benchmark   # Benchmark tổng
```

### 10.3 Cam kết hiệu năng

| Hạng mục | Mục tiêu | Ghi chú |
|---|---|---|
| Phân trang lưới ảo | ≤ 50 ms | Keyset cursor, không offset |
| Tiêu thụ RAM khi import | ≤ 20 MB | Streaming, không nạp toàn bộ file |
| Lưu trữ bản ghi | Insert-only | Không cập nhật/xoá dòng |

---

## 11. Tài liệu Tham khảo

| Tài liệu | Nội dung |
|---|---|
| `src/backend/README.md` | Hướng dẫn vận hành backend chi tiết |
| `src/frontend/README.md` | Kiến trúc, cài đặt, chạy và kiểm thử frontend |
| `src/backend/src/shared/README.md` | Kiến trúc tầng shared, event bus, outbox/inbox |
| `src/backend/src/modules/README.md` | Tổng quan 13 module nghiệp vụ phẳng và luật phụ thuộc |
| `src/backend/src/modules/*/README.md` | Đặc tả từng module nghiệp vụ |
| `docs/README.md` | Mục lục tài liệu |
| `docs/adr/0003-all-simple-modular-monolith.md` | ADR-0003: chuyển toàn bộ 13 module sang cấu trúc phẳng |
| `docs/restructures/7_api_contracts_v8.md` | Hợp đồng API đầy đủ (85 route) |
| `docs/restructures/24_open_decisions_resolved.md` | 24 quyết định thiết kế đã chốt |
| `docs/frontend-handover/README.md` | Bàn giao API cho nhóm frontend |
| `docs/frontend-handover/02-realtime-and-env.md` | Giao thức realtime & biến môi trường |
| `docs/test-reports/test-pyramid-report-2026-11-26.md` | Báo cáo kiểm thử 9 tầng & đo tải k6 |
| `docs/test-reports/benchmark-summary-2026-11-25.md` | Tổng hợp kết quả benchmark 5 mô hình AI |
| `docs/report/` | 4 tài liệu: kiến trúc module & API, schema MongoDB, công nghệ kỹ thuật, nghiệm thu UI-UX 2D |
| `docs/prompting/log/README.md` | Nhật ký sử dụng AI theo quy trình phát triển, sửa lỗi và tối ưu |

---

## 12. Giấy phép & Tác giả

Dự án học phần, trường Đại học Giao thông Vận tải TP.HCM (UTH) - Khoa Công nghệ Thông tin.
