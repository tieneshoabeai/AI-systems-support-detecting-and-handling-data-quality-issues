# Luồng "Chạy phân tích" — dữ liệu đi qua từng lớp, kèm code thật

> **Nguồn code:** nhánh `demo26112026`, BE đã làm phẳng 29/11 (ADR-0003). BE lấy từ `src/backend/src` (gốc nhánh Hoà); FE lấy từ `src/frontend/src` (nhánh `frontend`).
> Mọi đoạn code dưới đây chép từ file thật, chỉ rút gọn bằng `// …`. Thẻ nguồn `[file:dòng]` bấm được trong VS Code.
> Ví dụ xuyên suốt: Analyst bấm **Chạy phân tích** cho project `6650…a1` có dataset 8 dòng × 5 cột. ID trong JSON là ví dụ.

## Toàn cảnh

```text
Client (bấm nút)
 → FE: Component → Hook → (Service: không có) → API → HTTP client (axios)
 → HTTP Request  POST /api/v1/projects/:projectId/analysis
 → BE: Node.js HTTP server → Express/Nest Middleware → Guard → Interceptor (chiều vào)
       → Pipe → Controller → Service (AnalysisService) → Repository → MongoDB
 → BE chiều về: Repository → Service → Controller → Interceptor (chiều ra) → Nest/Express gửi response
 → HTTP Response 201 { success: true, data: {…} }
 → FE: HTTP client kiểm status + đọc body → API trả data → Hook/State cập nhật → Component vẽ lại
 → Client thấy bảng kết quả
```

**Hai điểm cần nói rõ với thầy:**

1. **FE không có tầng Service nghiệp vụ.** FE không tự tính toán gì về chất lượng dữ liệu. File `analysis.service.ts` thực chất là **tầng API**: chỉ dựng path và method rồi gọi HTTP client. Mọi nghiệp vụ nằm ở BE.
2. **"Service" ở BE là `AnalysisService`.** Module `analysis` để phẳng: controller, service, repository nằm cùng thư mục, mỗi use case là một method. Service gọi Repository qua **port** (interface), không gọi Mongoose trực tiếp.

**HTTP client là axios**, không phải `fetch`. Trong trình duyệt, axios gửi request bằng XMLHttpRequest.

## Cấu trúc module `analysis` (BE) — các file nằm trên luồng

```text
src/backend/src/modules/analysis/
├── analysis.module.ts        ← đăng ký schema + gắn port → repository
├── analysis.controller.ts    ← CONTROLLER  POST projects/:projectId/analysis + Zod schema của body
├── analysis.service.ts       ← SERVICE     (đọc dữ liệu, tính DQ/tương quan/VIF, lưu)
├── analysis.types.ts         ← interface AnalysisRepositoryPort + token
├── dq.util.ts, vif.util.ts … ← hàm thuần
├── analysis.repository.ts    ← REPOSITORY  (Mongoose)
├── analysis-run.schema.ts …  ← schema các collection
└── ai-worker.service.ts      ← worker nền gọi AI (sau khi response đã trả)
```

Service còn dùng 3 port của module khác, đều đi qua `index.ts` của module đó (quy tắc MM2):

- `PROJECT_ACCESS_PORT` (projects): đọc project.
- `DATASET_REPOSITORY_PORT` (datasets): đọc metadata dataset.
- `RECORD_QUERY_PORT` (datasets): đọc các dòng dữ liệu.

Nguồn: [analysis.service.ts:83-104](../../src/backend/src/modules/analysis/analysis.service.ts#L83)

---

# A. Chiều đi

## 1. Client — người dùng bấm nút

**Dữ liệu:** một cú click và các tham số đang chọn trên form (mặc định `pearson`, `iqr`, `top_n=10`, `chart_top_n=5`).

```tsx
// views/processing/project/sections/live-analysis-panel.tsx
<Button disabled={Boolean(runBlocked) || busy || loadingResult}
  onClick={() => { void runAnalysis() }}>Chạy phân tích</Button>
```

Nguồn: [live-analysis-panel.tsx:208-209](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L208)

Nút bị khoá nếu đang offline, dataset chưa xử lý xong, user không có quyền chạy, hoặc tham số ngoài khoảng: [live-analysis-panel.tsx:196-199](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L196)

## 2. FE · Component — gom tham số, gọi service

**Vào:** click. **Ra:** lời gọi `service.run(projectId, body)`.

```tsx
// state của form nằm ngay trong component
const [correlationMethod, setCorrelationMethod] = useState<'pearson' | 'spearman'>('pearson')
const [outlierMethod, setOutlierMethod] = useState<'iqr' | 'modified_zscore' | 'both'>('iqr')
const [topN, setTopN] = useState(10)
const [chartTopN, setChartTopN] = useState(5)

const action = async (operation: () => Promise<void>) => {
  if (mutationActive.current) return          // chặn bấm 2 lần liên tiếp
  mutationActive.current = true
  setBusy(true); setError(''); setStatus('')
  try { await operation() } catch (cause) { setError(message(cause)) } finally { mutationActive.current = false; setBusy(false) }
}
const runAnalysis = () => action(async () => {
  const result = await service!.run(project.id, {
    correlation_method: correlationMethod,
    outlier_method: outlierMethod,
    top_n: topN,
    chart_top_n: chartTopN,
  })
  // … (xem bước 17 — chiều về)
})
```

Nguồn: [live-analysis-panel.tsx:39-42](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L39), [live-analysis-panel.tsx:127-139](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L127)

## 3. FE · Hook — lấy service theo phiên đăng nhập

**Vào:** React context. **Ra:** `store.analysisService`, đã gắn sẵn HTTP client có token của phiên.

```tsx
// hooks/management/use-management-store.ts
export const ManagementStoreContext = createContext<ManagementStore | null>(null)
export function useManagementStore(): ManagementStore {
  const store = useContext(ManagementStoreContext)
  if (store === null) throw new Error('ManagementStoreContext requires a provider.')
  return store
}

// trong component
const store = useManagementStore()
const service = store.analysisService
```

Nguồn: [use-management-store.ts:6-11](../../src/frontend/src/hooks/management/use-management-store.ts#L6), [live-analysis-panel.tsx:35-38](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L35)

Store được tạo một lần mỗi phiên, cùng với HTTP client đọc token:

```tsx
// views/application/management-data-provider.tsx
const transport = createAxiosClient({
  readToken: () => {
    // …
    return current.status === 'valid' && current.session.accountId === snapshot.accountId
      ? current.session.accessToken : null
  },
})
const data = createManagementStore(api, sessionAccount(snapshot), { /* … */ })

// services/management/management.store.ts
const analysisService = createAnalysisService(sessionApi)
```

Nguồn: [management-data-provider.tsx:60-69](../../src/frontend/src/views/application/management-data-provider.tsx#L60), [management.store.ts:611](../../src/frontend/src/services/management/management.store.ts#L611)

## 4. FE · Service — không có

FE không có lớp xử lý nghiệp vụ cho phân tích. Dữ liệu từ component đi thẳng sang tầng API (bước 5).

## 5. FE · API — dựng path + method

**Vào:** `projectId`, body. **Ra:** `{ path: '/projects/6650…a1/analysis', method: 'POST', auth: 'session', data: body }`.

```ts
// services/processing/analysis.service.ts
export function createAnalysisService(api: ApiClient) {
  const projectPath = (projectId: string, suffix: string) =>
    `/projects/${encodeURIComponent(projectId)}/${suffix}`
  const request = <T>(path: string, options = {}) =>
    api.request<T>({ path, auth: 'session', ...options })

  return {
    run: (projectId: string, data: RunAnalysisInput, signal?: AbortSignal) =>
      request<SavedAnalysisResult>(projectPath(projectId, 'analysis'), { method: 'POST', data, ...(signal ? { signal } : {}) }),
    // getResult, getJob, retryJob, …
  }
}
```

Nguồn: [analysis.service.ts:24-32](../../src/frontend/src/services/processing/analysis.service.ts#L24)

Kiểu `RunAnalysisInput` được **sinh tự động từ Swagger của BE** (`types/services-type/analysis.ts`), nên FE không đoán cấu trúc body.

## 6. FE · HTTP client (axios) — gắn token, gửi request

**Vào:** `{ path, method, auth, data }`. **Ra:** HTTP request thật.

```ts
// lib/axios-client.ts
const instance = axios.create({ baseURL: config.baseUrl, timeout: config.timeoutMs })
// …
const url = resolveApiPath(request.path, config.baseUrl)   // chặn path thoát khỏi base URL
const headers: Record<string, string> = {}
if (request.auth === 'session') {
  const token = options.readToken?.()
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new ApiError({ kind: 'session', message: 'Chưa có token của phiên đăng nhập để gửi yêu cầu.' })
  }
  headers['Authorization'] = `Bearer ${token}`
}
const response = await instance.request<unknown>({ url, method, data: request.data, timeout, headers })
```

Nguồn: [axios-client.ts:72-76](../../src/frontend/src/lib/axios-client.ts#L72), [axios-client.ts:87-124](../../src/frontend/src/lib/axios-client.ts#L87)

## 7. HTTP Request trên mạng

```http
POST /api/v1/projects/6650…a1/analysis HTTP/1.1
Host: localhost:3000
Origin: http://localhost:5173
Authorization: Bearer eyJhbGciOiJIUzI1NiIs…
Content-Type: application/json

{"correlation_method":"pearson","outlier_method":"iqr","top_n":10,"chart_top_n":5}
```

Trình duyệt gửi preflight `OPTIONS` trước, vì đây là request khác origin (5173 → 3000) và có header `Authorization`. CORS ở bước 8 trả lời preflight này.

## 8. BE · Node.js HTTP server + Express/Nest Middleware

**Vào:** request thô. **Ra:** request đã có header bảo mật, được CORS cho qua và gắn `requestId`.

```ts
// main.ts — Nest tạo app trên Express; app.listen mở Node.js HTTP server
const app = await NestFactory.create(AppModule, httpsOptions ? { httpsOptions } : {})
app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true, preload: true } }))
app.use(cookieParser())
app.enableCors({ origin: /* whitelist CORS_ORIGIN */, credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', /* … */] })
app.setGlobalPrefix(apiPrefix /* 'api/v1' */, { exclude: [/* health */] })
// …
await app.listen(actualPort)
```

```ts
// app.module.ts — middleware của Nest chạy cho mọi route
configure(consumer: MiddlewareConsumer): void {
  consumer.apply(RequestIdMiddleware).forRoutes('*');
}

// shared/interfaces/middleware/request-id.middleware.ts
use(req: Request, res: Response, next: NextFunction): void {
  const incoming = (req.headers['x-request-id'] as string) || '';
  const id = incoming.trim() || randomUUID();
  (req as unknown as Record<string, unknown>).requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
```

Nguồn: [main.ts:43-46](../../src/backend/src/main.ts#L43), [main.ts:67-108](../../src/backend/src/main.ts#L67), [main.ts:159](../../src/backend/src/main.ts#L159), [app.module.ts:80-82](../../src/backend/src/app.module.ts#L80), [request-id.middleware.ts:5-12](../../src/backend/src/shared/interfaces/middleware/request-id.middleware.ts#L5)

## 9. BE · Guard — chặn spam → kiểm JWT → kiểm quyền

**Vào:** request. **Ra:** `req.user = { userId, email, role, sessionId }`, hoặc lỗi 429 / 401 / 403.

Các guard chạy theo thứ tự sau:

**9a. ThrottlerGuard** (toàn cục): mặc định 200 request / 60 giây.

```ts
// app.module.ts
ThrottlerModule.forRootAsync({ /* … */ useFactory: (config) => [{
  name: 'default',
  ttl: config.get<number>('THROTTLE_DEFAULT_TTL_MS', 60_000),
  limit: config.get<number>('THROTTLE_DEFAULT_LIMIT', 200),
}] }),
// …
providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
```

Nguồn: [app.module.ts:34-47](../../src/backend/src/app.module.ts#L34), [app.module.ts:69-72](../../src/backend/src/app.module.ts#L69)

**9b. JwtAuthGuard**, gắn ở cấp controller: kiểm chữ ký và hạn của token, rồi tra lại user trong DB.

```ts
// analysis.controller.ts
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller()
export class AnalysisController { /* … */ }

// modules/auth/jwt.strategy.ts
super({
  jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
  ignoreExpiration: false,
  secretOrKey: config.get<string>('JWT_ACCESS_SECRET') || 'default_jwt_secret',
});
async validate(payload: JwtPayload): Promise<CurrentUserPayload> {
  const user = await this.users.findById(payload.sub);
  if (!user || !canUserLogin(user.status, user.deletedAt)) {
    throw new UnauthenticatedError('Tài khoản không tồn tại, đã bị khóa hoặc đã bị xóa mềm');
  }
  return { userId: user.id, email: user.email, role: user.role, sessionId: payload.sessionId };
}
```

Nguồn: [analysis.controller.ts:52-53](../../src/backend/src/modules/analysis/analysis.controller.ts#L52), [jwt-auth.guard.ts:14-25](../../src/backend/src/shared/interfaces/guards/jwt-auth.guard.ts#L14), [jwt.strategy.ts:25-44](../../src/backend/src/modules/auth/jwt.strategy.ts#L25)

**9c. PoliciesGuard (CASL):** nạp vai trò của user trong các workspace/project, rồi kiểm quyền `Execute Analysis`.

```ts
// analysis.controller.ts — khai báo quyền cần cho route này
@PolicyResource('Analysis', ProjectScopePolicyLoader, 'projectId')
@CheckPolicies((ability) => ability.can(Action.Execute, 'Analysis'))

// shared/interfaces/casl/policies.guard.ts
if (!user.projectRoles) {
  const prjCtx = await this.resolvePort<ProjectContextPort>(PROJECT_CONTEXT_PORT);
  if (prjCtx) user.projectRoles = (await prjCtx.resolve(user.userId)).roles;
}
const ability = this.caslAbilityFactory.createForUser(user);
// …
if (checkedAtLeastOne && !isStaticallyAllowed) {
  throw new ForbiddenError('Không có quyền thực hiện thao tác này (Static check failed)');
}

// shared/interfaces/casl/casl-ability.factory.ts — PROJ-MEMBER được Execute, PROJ-VIEWER chỉ Read
if (memberProjects.length > 0) {
  can([Action.Create, Action.Read, Action.Update, Action.Execute], 'Analysis', { project_id: { $in: memberProjects } });
}
```

Nguồn: [analysis.controller.ts:69-70](../../src/backend/src/modules/analysis/analysis.controller.ts#L69), [policies.guard.ts:76-173](../../src/backend/src/shared/interfaces/casl/policies.guard.ts#L76), [casl-ability.factory.ts:136-153](../../src/backend/src/shared/interfaces/casl/casl-ability.factory.ts#L136)

## 10. BE · Interceptor chiều vào — bắt đầu đo giờ

**Vào:** request đã qua guard. **Ra:** request nguyên vẹn; interceptor chỉ "bọc" lời gọi để xử lý ở chiều về.

```ts
// main.ts — Transform ở ngoài, Logging ở trong
app.useGlobalInterceptors(new TransformInterceptor(), new LoggingInterceptor());

// shared/interfaces/interceptors/logging.interceptor.ts
intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
  const { method, url } = context.switchToHttp().getRequest<Request>();
  const now = Date.now();                    // ← chiều vào: ghi thời điểm bắt đầu
  return next.handle().pipe(
    tap(() => this.logger.log(`[${method}] ${url} - Completed in ${Date.now() - now}ms`)),
  );
}
```

Nguồn: [main.ts:112](../../src/backend/src/main.ts#L112), [logging.interceptor.ts:20-32](../../src/backend/src/shared/interfaces/interceptors/logging.interceptor.ts#L20)

## 11. BE · Pipe — validate body bằng Zod

**Vào:** body JSON thô. **Ra:** `dto` đã đúng kiểu và đã điền mặc định, hoặc lỗi **400 VALIDATION_ERROR** kèm danh sách field sai.

```ts
// modules/analysis/analysis.controller.ts
export const RunAnalysisSchema = z.object({
  correlation_method: z.enum(['pearson', 'spearman']).default('pearson'),
  outlier_method: z.enum(['iqr', 'modified_zscore', 'both']).default('iqr'),
  top_n: z.coerce.number().int().min(1).max(100).default(10),
  chart_top_n: z.coerce.number().int().min(1).max(20).default(5),
});

// shared/interfaces/pipes/zod-validation.pipe.ts
const result = this.schema.safeParse(value);
if (!result.success) {
  const formattedErrors = result.error.errors.map((err) => ({
    field: err.path.join('.'), message: err.message, code: err.code,
  }));
  throw new ValidationError('Dữ liệu gửi lên không hợp lệ.', { fields: formattedErrors });
}
return result.data;
```

Nguồn: [analysis.controller.ts:41-46](../../src/backend/src/modules/analysis/analysis.controller.ts#L41), [zod-validation.pipe.ts:9-29](../../src/backend/src/shared/interfaces/pipes/zod-validation.pipe.ts#L9)

## 12. BE · Controller — mỏng, chỉ chuyển tiếp

**Vào:** `projectId` (từ URL), `user` (từ guard), `dto` (từ pipe). **Ra:** lời gọi `analysisService.runAnalysis(...)`.

```ts
// modules/analysis/analysis.controller.ts
@Post('projects/:projectId/analysis')
@ApiZodBody(RunAnalysisSchema)
@PolicyResource('Analysis', ProjectScopePolicyLoader, 'projectId')
@CheckPolicies((ability) => ability.can(Action.Execute, 'Analysis'))
async runAnalysis(
  @Param('projectId') projectId: string,
  @CurrentUser() user: CurrentUserPayload,
  @Body(new ZodValidationPipe(RunAnalysisSchema)) dto: RunAnalysisDto,
): Promise<Record<string, unknown>> {
  const data = await this.analysisService.runAnalysis(projectId, dto, user.userId);
  return data;
}
```

Nguồn: [analysis.controller.ts:62-79](../../src/backend/src/modules/analysis/analysis.controller.ts#L62)

## 13. BE · Service (`AnalysisService`) — nghiệp vụ chính

**Vào:** `projectId`, `dto`, `userId`. **Ra:** object kết quả (bước 16).

**13a. Giới hạn số phân tích chạy cùng lúc.** Hết chỗ thì trả **429** kèm `Retry-After`.

```ts
async runAnalysis(projectId: string, dto: RunAnalysisInput, userId?: string) {
  return this.concurrencyGuard.run(() => this.executeAnalysis(projectId, dto, userId));
}
```

**13b. Đọc project và dataset qua port của module khác.** Kiểm lỗi tên cột, rồi kiểm số dòng (quá 50 000 dòng → **413**).

```ts
const project = await this.projects.getProjectById(projectId);
const dataset = await this.datasetsRepository.findByProject(projectId);
if (!dataset) throw new NotFoundError('Project chưa có dataset để phân tích');
// … chặn nếu dataset còn lỗi tên cột (rỗng/trùng)
assertAnalysisRowLimit(dataset.rowCount, resolveAnalysisMaxRows(this.configService.get('ANALYSIS_MAX_ROWS')));
```

**13c. Đọc toàn bộ dòng của dataset**, đổi key cột `c0, c1, …` sang tên cột:

```ts
const recordRows = await this.records.listAllRecords(dataset.id);   // → MongoDB (bước 14)
const keyToName = new Map(dataset.columns.map((c) => [c.key, c.name] as const));
// … mỗi dòng: { rowIndex, values: { tuoi: 34, thu_nhap: 12.5, … } }
```

**13d. Tạo dấu vân tay đầu vào** (fingerprint) và **ghi một AnalysisRun** ở trạng thái `running`:

```ts
const fp = computeInputFingerprint({ id: dataset.id, fileChecksum: dataset.fileChecksum, rowCount: dataset.rowCount, columns: /* … */ }, /* config */);
const run = await this.analysisRepository.create({
  projectId: project.id, workspaceId: project.workspaceId, datasetId: dataset.id,
  status: 'running', inputFingerprint: fp, config, startedBy: userId, startedAt,
});
```

**13e. Tính toán bằng các hàm thuần (`*.util.ts`):**

```ts
const { cells, notes } = buildCorrelationMatrix(analyzable, rows, dto.correlation_method);  // tương quan
const vifComp = computeVif(numericCols, rows);                                              // đa cộng tuyến
const dqBase = computeDq0102(selectedKeys, rowWrappers);                                    // DQ-01 thiếu, DQ-02 trùng
const dq03Rows = computeDq03(/* cột + kiểu */, rowWrappers);                                // DQ-03 sai kiểu
// … DQ-04 ngoại lai theo outlier_method
const dqSummary = {
  totalScanned: rowWrappers.length, columns: dqColumns,
  duplicateGroups: dqBase.duplicateGroups, duplicateRowCount: dqBase.duplicateRowCount,
  fullyMissingRows: dqBase.fullyMissingRows, partiallyMissingRows: dqBase.partiallyMissingRows, notes: [/* … */],
};
```

**13f. Lưu bằng chứng tới từng ô**, gồm dòng nào, cột nào và loại lỗi gì. Giá trị trong bằng chứng đã được che PII:

```ts
await this.analysisRepository.insertEvidences(evidenceDocs);
```

**13g. Kết thúc run, lưu kết quả, tạo job AI ở trạng thái `pending`, đánh dấu các kết quả cũ là `stale`:**

```ts
await this.analysisRepository.updateById(run.id, { $set: { status: 'succeeded', finished_at, duration_ms } });
const result = await this.analysisRepository.saveResult({
  analysis_run_id: run.id, project_id: project.id, dataset_id: dataset.id, input_fingerprint: fp,
  is_stale: false,
  dq05: { status: 'unassessed', reason: 'no_rule_confirmed', rules: [], violations: [] },
  correlationMatrix: { method: dto.correlation_method, columns: /* … */, cells, notes, totalScanned: rows.length },
  vif: { columns: vifComp.columns, rows: vifComp.rows, commonN: vifComp.commonN, /* … */ },
  aiCorrelationAssessment: { status: 'pending', notablePairs: [], promptVersion: 'corr-v1', /* … */ },
  dq_summary: dqSummary, descriptive, imbalance, timeAnalysis, evidenceSummary, /* … */
});
const job = await this.analysisRepository.createJob({
  analysis_run_id: run.id, project_id: project.id, dataset_id: dataset.id, input_fingerprint: fp,
  status: 'pending', attempt: 0, model_id: this.configService.get<string>('AI_MODEL_ID') ?? null, prompt_version: 'corr-v1',
});
await this.analysisRepository.markResultsStale(projectId, run.id, 'superseded_by_new_run');
// … gửi thông báo cho người chạy (lỗi thông báo không làm hỏng luồng chính)
return this.toApiShape(result.id, run.id, fp, job.id, promptPreview);   // → chiều về (bước 16)
```

**13h. Có lỗi ở bất kỳ đâu trong khối trên:** run chuyển sang `failed`, rồi lỗi được ném tiếp cho Exception Filter (mục C).

```ts
} catch (err: unknown) {
  await this.analysisRepository.updateById(run.id, { $set: { status: 'failed', /* … */ error: { code: 'ANALYSIS_FAILED', message } } });
  // …
  throw err;
}
```

Nguồn: [analysis.service.ts:121-127](../../src/backend/src/modules/analysis/analysis.service.ts#L121), [:164-168](../../src/backend/src/modules/analysis/analysis.service.ts#L164), [:200-203](../../src/backend/src/modules/analysis/analysis.service.ts#L200), [:230-251](../../src/backend/src/modules/analysis/analysis.service.ts#L230), [:312](../../src/backend/src/modules/analysis/analysis.service.ts#L312), [:338-347](../../src/backend/src/modules/analysis/analysis.service.ts#L338), [:381-383](../../src/backend/src/modules/analysis/analysis.service.ts#L381), [:415-426](../../src/backend/src/modules/analysis/analysis.service.ts#L415), [:505-519](../../src/backend/src/modules/analysis/analysis.service.ts#L505), [:680-685](../../src/backend/src/modules/analysis/analysis.service.ts#L680), [:703-757](../../src/backend/src/modules/analysis/analysis.service.ts#L703), [:804-815](../../src/backend/src/modules/analysis/analysis.service.ts#L804), [:835-866](../../src/backend/src/modules/analysis/analysis.service.ts#L835)

## 14. BE · Repository — nơi duy nhất chạm Mongoose

Service chỉ biết interface `AnalysisRepositoryPort`. Module gắn interface đó với class Mongoose thật:

```ts
// modules/analysis/analysis.module.ts
MongooseModule.forFeature([
  { name: 'AnalysisRun', schema: AnalysisRunSchema },
  { name: 'AnalysisResult', schema: AnalysisResultSchema },
  { name: 'AiJob', schema: AiJobSchema },
  { name: 'CellEvidence', schema: CellEvidenceSchema },
  // …
]),
// …
{ provide: ANALYSIS_REPOSITORY_PORT, useExisting: AnalysisRepository },
```

```ts
// modules/analysis/analysis.repository.ts
async create(data): Promise<AnalysisRunRecord> {
  const persisted = toAnalysisRunPersistence({ projectId, workspaceId, datasetId, status: 'running', /* … */ });
  const inst = new this.runModel({ ...persisted, ...extra, deleted_at: null });
  const saved = await inst.save({ session: resolveMongoSession(undefined) });
  return toAnalysisRunRecord(saved);            // document Mongo → record domain (camelCase)
}
async saveResult(doc) {
  const persistence = { ...raw, deleted_at: null };
  persistence.analysis_run_id = oid(analysisRunId);   // string → ObjectId
  // …
  return toAnalysisResultRecord(await new this.resultModel(persistence).save({ session: s }));
}
async markResultsStale(projectId, keepRunId, reason) {
  return this.resultModel.updateMany(
    { project_id: oid(projectId), deleted_at: null, is_stale: false, analysis_run_id: { $ne: oid(keepRunId) } },
    { $set: { is_stale: true, stale_reason: reason } }, { session: resolveMongoSession(undefined) }).exec();
}
async createJob(doc) { /* camelCase → snake_case, string → ObjectId, rồi save */ }

// modules/datasets/record-query.repository.ts (module datasets)
async listAllRecords(datasetId: string): Promise<RecordRow[]> {
  const docs = await this.recordModel.find({ dataset_id: new Types.ObjectId(datasetId) }).sort({ row_index: 1 }).lean().exec();
  return docs.map(toRow);
}
```

Nguồn: [analysis.module.ts:44-63](../../src/backend/src/modules/analysis/analysis.module.ts#L44), [analysis.repository.ts:88-125](../../src/backend/src/modules/analysis/analysis.repository.ts#L88), [:152-165](../../src/backend/src/modules/analysis/analysis.repository.ts#L152), [:182-205](../../src/backend/src/modules/analysis/analysis.repository.ts#L182), [record-query.repository.ts:342-345](../../src/backend/src/modules/datasets/record-query.repository.ts#L342)

## 15. Database — MongoDB

Một lần "Chạy phân tích" chạm 5 collection:

| Thao tác | Collection | Repository | Ghi gì |
|---|---|---|---|
| đọc | `datasetrecords` | `listAllRecords` | mỗi dòng CSV là 1 document `{ dataset_id, row_index, props: { c0, c1, … } }` |
| ghi + sửa | `analysisruns` | `create`, `updateById` | `running` → `succeeded` / `failed`, `input_fingerprint`, `config`, `duration_ms` |
| ghi nhiều | `cellevidences` | `insertEvidences` | bằng chứng từng ô (cột, dòng, loại lỗi, giá trị đã che) |
| ghi | `analysisresults` | `saveResult` | `dq_summary`, `correlationMatrix`, `vif`, `aiCorrelationAssessment: pending`, … |
| sửa nhiều | `analysisresults` | `markResultsStale` | kết quả cũ của project → `is_stale: true` |
| ghi | `aijobs` | `createJob` | job AI `pending`, `prompt_version: corr-v1` |

Schema của `analysisruns`:

```ts
// modules/analysis/analysis-run.schema.ts
export const AnalysisRunSchema = new Schema<IAnalysisRun>({
  project_id: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  workspace_id: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
  dataset_id: { type: Schema.Types.ObjectId, ref: 'Dataset', required: true },
  status: { type: String, enum: ['pending', 'running', 'succeeded', 'failed'], required: true, default: 'pending', index: true },
  input_fingerprint: { type: String, required: true, index: true },
  config: { type: Schema.Types.Mixed, required: true },
  // started_by, started_at, finished_at, duration_ms, error, deleted_at
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });
AnalysisRunSchema.index({ project_id: 1, created_at: -1 });
```

Nguồn: [analysis-run.schema.ts:31-56](../../src/backend/src/modules/analysis/analysis-run.schema.ts#L31)

---

# B. Chiều về

## 16. BE · Repository → Service → Controller — dựng response

Mỗi Repository trả về **record domain** (camelCase), không trả document Mongoose thô. Cuối service, `toApiShape` đọc lại kết quả vừa lưu rồi chọn ra các field gửi cho client:

```ts
// modules/analysis/analysis.service.ts
private async toApiShape(resultId, runId, fingerprint, jobId, promptPreview) {
  const result = await this.analysisRepository.findResultByRun(runId);
  if (!result) throw new NotFoundError('Không tìm thấy kết quả phân tích');
  return {
    analysisId: resultId,
    analysisRunId: runId,
    inputFingerprint: fingerprint,
    dq05: result.dq05,
    dqSummary: result.dq_summary ?? null,
    descriptive: result.descriptive ?? null,
    // imbalance, timeAnalysis, evidenceSummary
    correlationMatrix: result.correlationMatrix,
    vif: result.vif,
    aiCorrelationAssessment: result.aiCorrelationAssessment,     // status: 'pending'
    pollUrl: jobId ? `/api/v1/analysis/jobs/${jobId}` : undefined,
  };
}
```

Controller nhận object này và `return data` nguyên vẹn ([analysis.controller.ts:77-78](../../src/backend/src/modules/analysis/analysis.controller.ts#L77)).

Nguồn: [analysis.service.ts:129-154](../../src/backend/src/modules/analysis/analysis.service.ts#L129)

## 17. BE · Interceptor chiều ra — bọc envelope, ghi log

Chiều ra đi ngược thứ tự chiều vào. `LoggingInterceptor` (lớp trong) ghi thời gian xử lý trước, sau đó `TransformInterceptor` (lớp ngoài) bọc kết quả vào `{ success, data }`:

```ts
// shared/interfaces/interceptors/transform.interceptor.ts
intercept(context: ExecutionContext, next: CallHandler): Observable<ApiResponse<T>> {
  return next.handle().pipe(
    map((data: T): ApiResponse<T> => {
      // file tải về (Content-Disposition / text/csv) hoặc data đã có envelope → giữ nguyên
      // …
      return { success: true, data };
    }),
  );
}
```

Nguồn: [transform.interceptor.ts:19-43](../../src/backend/src/shared/interfaces/interceptors/transform.interceptor.ts#L19), [logging.interceptor.ts:26-31](../../src/backend/src/shared/interfaces/interceptors/logging.interceptor.ts#L26)

## 18. BE · NestJS/Express gửi response

Route `@Post` mặc định trả **201**. Express serialize object thành JSON và gửi đi qua Node.js HTTP server, kèm các header đã gắn ở bước 8 (helmet, CORS, `X-Request-Id`).

## 19. HTTP Response trên mạng

```http
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8
X-Request-Id: 3f2c…
Access-Control-Allow-Origin: http://localhost:5173

{
  "success": true,
  "data": {
    "analysisId": "6651…b2",
    "analysisRunId": "6651…b0",
    "inputFingerprint": "sha256:…",
    "dqSummary": { "totalScanned": 8, "duplicateRowCount": 1, "partiallyMissingRows": 1, "columns": [ … ] },
    "correlationMatrix": { "method": "pearson", "cells": [ { "colA": "tuoi", "colB": "thu_nhap", "coef": 0.62, … } ] },
    "vif": { "rows": [ … ], "commonN": 7 },
    "aiCorrelationAssessment": { "status": "pending", … },
    "pollUrl": "/api/v1/analysis/jobs/6651…b4"
  }
}
```

## 20. FE · HTTP client — kiểm status, đọc body, bóc envelope

- **Status 2xx:** axios trả response bình thường, client kiểm cấu trúc `{ success: true, data }` rồi chỉ trả phần `data`.
- **Status khác 2xx:** axios ném lỗi, `normalizeApiError` chuyển thành `ApiError` có `status`, `code` và `message`. Với lỗi 5xx, message gửi lên UI là câu chung, không lộ thông báo nội bộ của server. Với 429, client đọc thêm `Retry-After`.

```ts
// lib/axios-client.ts
if (response.status === 204) { /* … */ return undefined as T }
if (request.responseType === 'blob') return response.data as T
return unwrapEnvelope<T>(response.data)
// …
} catch (error) {
  throw normalizeApiError(error)
}

const unwrapEnvelope = <T>(value: unknown): T => {
  if (!isRecord(value) || value['success'] !== true || !Object.hasOwn(value, 'data')
    || (value['meta'] !== undefined && !isRecord(value['meta']))) {
    throw new ApiError({ kind: 'invalid-response', message: 'Phản hồi API không đúng cấu trúc success/data.' })
  }
  return (value as ApiEnvelope<T>).data
}

// lib/api-error.ts
if (error.response) {
  const status = error.response.status
  const serverError = readServerError(error.response.data)
  const isClientError = status >= 400 && status < 500
  const message = isClientError && typeof serverError?.['message'] === 'string'
    ? serverError['message']
    : status >= 500 ? 'Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại sau.' : 'Yêu cầu không được máy chủ chấp nhận.'
  // … code, details, retryAfterMs (429), fieldErrors (400)
}
```

Nguồn: [axios-client.ts:126-137](../../src/frontend/src/lib/axios-client.ts#L126), [axios-client.ts:51-66](../../src/frontend/src/lib/axios-client.ts#L51), [api-error.ts:56-96](../../src/frontend/src/lib/api-error.ts#L56)

## 21. FE · API — trả `data` cho component

`service.run(...)` resolve thành đúng object `data` ở bước 19, kiểu `SavedAnalysisResult`. Tầng API không biến đổi gì thêm ([analysis.service.ts:31-32](../../src/frontend/src/services/processing/analysis.service.ts#L31)).

## 22. FE · Service — không có

Giống chiều đi: FE không có lớp xử lý nghiệp vụ.

## 23. FE · Hook / State — cập nhật state

State kết quả nằm trong component (`useState`). Hook `useManagementStore` chỉ cấp service, không giữ kết quả phân tích.

```tsx
const [latestResult, setLatestResult] = useState<RecordValue | null>(null)
// …
const record = asRecord(result)
setLatestResult(record)                 // kết quả DQ + tương quan + VIF
setResultError('')
setJobId(jobFromResult(record))         // lấy jobId từ pollUrl để theo dõi AI
setJob(null)
setStatus('Đã nhận kết quả chạy phân tích.')
```

Nguồn: [live-analysis-panel.tsx:44](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L44), [live-analysis-panel.tsx:140-149](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L140), [live-analysis-panel.tsx:23-24](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L23)

## 24. FE · Component — React vẽ lại

`setLatestResult` làm React render lại `LiveAnalysisPanel`. Phần kết quả chuyển sang `AnalysisResultOverview`, component này đọc `dqSummary`, `descriptive` và `correlationMatrix` để vẽ bảng:

```tsx
// live-analysis-panel.tsx
{loadingResult ? <ModuleNotice tone="loading">Đang tải kết quả…</ModuleNotice>
  : resultError ? <ModuleNotice tone="error">{resultError}</ModuleNotice>
    : latestResult ? <AnalysisResultOverview result={latestResult} runId={analysisId} service={service} />
      : <ModuleNotice>Chưa có kết quả phân tích cho project này.</ModuleNotice>}

// analysis-result-overview.tsx
const quality = isRecord(result['dqSummary']) ? result['dqSummary'] : null
const matrix = isRecord(result['correlationMatrix']) ? result['correlationMatrix'] : null
const qualityMetrics = quality ? [
  ['Dòng đã quét', quality['totalScanned']],
  ['Dòng trùng', quality['duplicateRowCount']],
  ['Dòng thiếu một phần', quality['partiallyMissingRows']],
  // …
] : []
```

Nguồn: [live-analysis-panel.tsx:232-240](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L232), [analysis-result-overview.tsx:17-31](../../src/frontend/src/views/processing/project/sections/analysis-result-overview.tsx#L17)

## 25. Client — người dùng thấy kết quả

Trên màn hình Data Analysis, khu "Kết quả gần nhất" hiện:

- Chỉ số chất lượng dữ liệu: dòng đã quét, dòng trùng, dòng thiếu.
- Thống kê mô tả của từng cột.
- Danh sách tương quan.

Khu "Tiến trình phân tích AI" hiện **Đang chờ xử lý**, vì job AI vừa được tạo ở trạng thái `pending` (xem phụ lục).

---

# C. Khi có lỗi

Lỗi ném ra ở bất kỳ bước nào từ 8 tới 16 đều được `AllExceptionsFilter` gom về **một khuôn JSON chung**. FE đọc khuôn này ở bước 20.

```ts
// shared/interfaces/filters/all-exceptions.filter.ts
response.status(status).json({
  success: false,
  error: { code, message, ...(details !== undefined ? { details } : {}), timestamp: new Date().toISOString(), path: request.url },
});
```

| Bước ném lỗi | Mã | Ví dụ |
|---|---|---|
| 9a Throttler | 429 | vượt 200 request / 60 giây |
| 9b JWT | 401 `UNAUTHENTICATED` | token hết hạn, sai chữ ký, user bị khoá |
| 9c CASL | 403 `FORBIDDEN` | user chỉ là viewer của project |
| 11 Zod | 400 `VALIDATION_ERROR` | `top_n: 500` → `details.fields` |
| 13a semaphore | 429 + `Retry-After` | đang có phân tích khác chạy |
| 13b | 404 / 400 / 413 | project chưa có dataset / lỗi tên cột / quá 50 000 dòng |

Nguồn: [all-exceptions.filter.ts:35](../../src/backend/src/shared/interfaces/filters/all-exceptions.filter.ts#L35), [all-exceptions.filter.ts:120-138](../../src/backend/src/shared/interfaces/filters/all-exceptions.filter.ts#L120), [main.ts:111](../../src/backend/src/main.ts#L111)

---

# Phụ lục — nhánh nền AI (sau khi response đã trả về)

Response 201 trả về ngay, không chờ AI. Phần AI chạy riêng:

1. **Worker** (`worker.ts`, cùng code với API) cứ 10 giây hỏi MongoDB một lần, nhận job `pending` → `running`:
   ```ts
   const job = await this.repository.claimPendingJob(LEASE_TIMEOUT_MS);
   ```
   Nguồn: [ai-worker.service.ts:78](../../src/backend/src/modules/analysis/ai-worker.service.ts#L78)
2. Worker dựng prompt `corr-v1` (ma trận, VIF, mẫu đã che PII, ví dụ few-shot), gọi Ollama, rồi **đối chiếu** mọi hệ số AI nêu ra với ma trận thật (lệch quá 0,01 thì loại claim đó). Kết quả ghi vào `analysisresults.aiCorrelationAssessment`.
3. **FE** hỏi `GET /analysis/jobs/:jobId` mỗi 2 giây, tối đa 30 lần. Khi job `succeeded`, FE gọi `GET /projects/:id/analysis/result` để lấy kết quả đầy đủ rồi `setLatestResult` lần nữa:
   ```tsx
   const pollIntervalMs = 2000
   const maxJobChecks = 30
   // …
   const payload = await serviceForJob.getJob(jobId, controller.signal)
   if (jobStatus === 'pending' || jobStatus === 'running') { /* hẹn 2 s hỏi lại */ }
   else if (jobStatus === 'succeeded') setLatestResult(asRecord(await serviceForJob.getResult(project.id, controller.signal)))
   ```
   Nguồn: [live-analysis-panel.tsx:25-26](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L25), [live-analysis-panel.tsx:82-125](../../src/frontend/src/views/processing/project/sections/live-analysis-panel.tsx#L82)
