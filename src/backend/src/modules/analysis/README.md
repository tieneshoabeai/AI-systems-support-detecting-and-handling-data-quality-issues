# Module `analysis` — Phân Tích DQ + AI + Báo Cáo

Trung tâm phân tích chất lượng dữ liệu: thuật toán DQ và thống kê nội bộ (không cần AI) + job AI `corr-v1` chạy nền + Tổng kết + báo cáo PDF. Mọi kết quả đều gắn `input_fingerprint` để phát hiện dữ liệu hoặc cấu hình đã đổi. Template: Simple, 44 tệp `.ts` (43 tệp mã nguồn + 1 tệp spec nội bộ).

## 1. Vị trí và vai trò

- Đường dẫn: `src/backend/src/modules/analysis/`
- Template: Simple (phẳng/service-based, 44 tệp `.ts`: 43 tệp mã nguồn + [`corr-vif-ai.spec.ts`](./corr-vif-ai.spec.ts), kèm thư mục font nhúng `assets/fonts/`).
- Sở hữu: 7 collection (`analysisruns`, `analysisresults`, `aijobs`, `cellevidences`, `fewshotexamples`, `projectsaves`, `reportjobs`).
- Cung cấp: `AnalysisRepository`, `ANALYSIS_REPOSITORY_PORT`, `RAG_FEW_SHOT_PORT`, `RagFewShotService` (qua `AnalysisModule`), cùng `AnalysisService`, `AnalysisReportService`, `AnalysisJobPolicyLoader`, `AnalysisRunPolicyLoader`, các hằng và hàm tiện ích tương quan / RAG few-shot (qua [`index.ts`](./index.ts)).
- Phụ thuộc: `datasets` (`DatasetsModule`, `DATASET_REPOSITORY_PORT`, `RECORD_QUERY_PORT`), `projects` (`ProjectsModule`, `PROJECT_ACCESS_PORT`, `ProjectScopePolicyLoader`), `notifications` (`NotificationsModule`, `NOTIFICATION_REPOSITORY_PORT`, `dispatchNotificationViaPorts`), `users` (`UsersModule`, `USER_REPOSITORY_PORT` kiểm tra công tắc nhận thông báo), `realtime` (`REALTIME_PORT` từ `@Global() RealtimeModule`, đẩy `analysis.completed`, `analysis.failed`, `ai.job.status` và sự kiện thông báo), `audit` (`AUDIT_LOGGER_PORT` từ `@Global() AuditModule`, ghi `AI_JOB_RETRIED`, `AI_RESULT_INGESTED`, `REPORT_FILE_DOWNLOADED`), `shared` (`StorageModule` / `STORAGE_PORT`, `JwtAuthGuard`, `PoliciesGuard`, `ZodValidationPipe`, `DEFAULT_EMBEDDING_DIM` / `normalizeEmbeddingDim`, `chart-data.util`, `missing-tokens.util`, `resolveMongoSession`).
- Được dùng bởi: `feedback` (`AnalysisModule`, `ANALYSIS_REPOSITORY_PORT`, `RAG_FEW_SHOT_PORT`, `computeTrustScore`, `extractErrorType`, `isEligibleForStore`, `mapFeedbackLabelToExampleLabel`, `normalizeExample`, `stripIdentifiers`).

## 2. Cây thư mục đầy đủ (43 tệp `.ts` + font PDF)

```text
analysis/
├── analysis.controller.ts               # @Controller() bare, 5 route phân tích & AI job + RunAnalysisSchema
├── summary.controller.ts                # @Controller() bare, 2 route tạo & xem Tổng kết
├── report.controller.ts                 # @Controller() bare, 2 route yêu cầu & tải PDF (audit REPORT_FILE_DOWNLOADED)
├── analysis.service.ts                  # AnalysisService: 6 method phân tích DQ/tương quan/VIF & vòng đời AI job corr-v1
├── analysis-report.service.ts           # AnalysisReportService: 5 method tạo/đọc Tổng kết & yêu cầu/tải báo cáo PDF
├── ai-worker.service.ts                 # AiWorkerService: poll job AI corr-v1, lease/heartbeat, gọi suy luận & grounding
├── report-worker.service.ts             # ReportWorkerService: poll ReportJob theo lease, dựng PDF & tải lên Storage
├── rag-few-shot.service.ts              # RagFewShotService: hiện thực RAG_FEW_SHOT_PORT (cơ chế T1)
├── analysis-notifier.service.ts         # AnalysisNotifierService: gửi thông báo analysis_completed/failed, ai_analysis_ready
├── analysis.repository.ts               # Hiện thực ANALYSIS_REPOSITORY_PORT trên 7 Mongoose model
├── analysis.mapper.ts                   # Chuyển đổi tài liệu Mongoose sang các bản ghi miền phẳng
├── local-inference.adapter.ts           # Hiện thực AiInferencePort (vLLM prod / Ollama dev, không log prompt)
├── system-resource-guard.adapter.ts     # Hiện thực RESOURCE_GUARD_PORT đọc /proc/meminfo chặn job khi thiếu RAM
├── analysis-job-policy.loader.ts        # AnalysisJobPolicyLoader nạp project/workspace theo :jobId chống IDOR
├── analysis-run-policy.loader.ts        # AnalysisRunPolicyLoader nạp project/workspace theo :analysisId
├── analysis-run.schema.ts               # AnalysisRunSchema (project_id, dataset_id, status, input_fingerprint, config)
├── analysis-result.schema.ts            # AnalysisResultSchema (dq_summary, correlationMatrix, vif, suspicions, charts)
├── ai-job.schema.ts                     # AiJobSchema (pending/running/succeeded/failed/skipped, attempt, lease)
├── few-shot-example.schema.ts           # FewShotExampleSchema (collection fewshotexamples, embedding, trust_score)
├── evidence-sample.util.ts              # parseFindingId, toEvidenceSampleItem (che giá trị ô lỗi)
├── cell-evidence.schema.ts              # CellEvidenceSchema (missing/duplicate/invalid_type/outlier, value_masked)
├── project-save.schema.ts               # ProjectSaveSchema lưu bản chụp Tổng kết & cờ is_stale
├── report-job.schema.ts                 # ReportJobSchema lưu tiến trình sinh PDF, storage_key, lease_expires_at, attempt
├── analysis.types.ts                    # Port, record interface, AiInferencePort, RESOURCE_GUARD_PORT, extractJsonObject
├── analysis.utils.ts                    # maskSampleValue bọc pii-mask.util theo cờ PII & vai trò cột
├── analysis-limit.util.ts               # DEFAULT_ANALYSIS_MAX_ROWS (50000), AnalysisConcurrencyGuard (trả 429)
├── pdf-builder.util.ts                  # buildReportPdfAsync với pdfkit & font DejaVuSans giữ dấu tiếng Việt
├── report-content.util.ts               # Hàm thuần buildReportSections dựng nội dung báo cáo PDF đầy đủ
├── dq.util.ts                           # DQ-01 thiếu, DQ-02 trùng dòng, DQ-03 sai kiểu, DQ-04 ngoại lệ (IQR / Modified-Z)
├── stats.util.ts                        # Thống kê mô tả, skewness, đánh giá mất cân bằng lớp, phân tích chuỗi thời gian
├── correlation.util.ts                  # pearson/spearman/cramers_v/eta_squared + MAX_CORRELATION_CELLS (10000000)
├── vif.util.ts                          # Hệ số phóng đại phương sai VIF đa cộng tuyến (ml-matrix)
├── suspicion.util.ts                    # detectSuspicions (15 mẫu nghi vấn nội bộ cho Tổng kết/PDF, không gửi AI)
├── column-role.util.ts                  # Tự suy luận vai trò cột identifier/category/measure/text/datetime
├── impact.util.ts                       # Xếp hạng mức ảnh hưởng high/medium/low, THRESHOLDS & khuyến nghị theo nhóm DQ
├── ai-grounding.util.ts                 # buildCorrV1Prompt & groundAiAssessment (Zod strict chống ảo giác số liệu AI)
├── rag-few-shot.util.ts                 # embedText (FNV-1a L2), cosineSimilarity, rankFewShot, stripIdentifiers (trần 50000)
├── pii-mask.util.ts                     # maskForAi che email/điện thoại/CCCD -> ***, identifier/text -> dạng hình thái
├── top-n.util.ts                        # DEFAULT_TOP_N (50), MAX_TOP_N (100), resolveTopN
├── date-parse.util.ts                   # Phân tích ngày chặt, tự suy thứ tự dmy/mdy trên toàn cột
├── input-fingerprint.util.ts            # computeInputFingerprint (FINGERPRINT_VERSION = 2, theo khóa cột c{i})
├── analysis.module.ts                   # Khai báo 7 schema, 3 controller, 6 service, repository, 2 adapter, 2 loader
├── index.ts                             # Public contract của module
├── corr-vif-ai.spec.ts                  # Unit test nội bộ kiểm chứng tương quan, VIF, grounding, RAG, DQ-01..04
└── assets/fonts/
    ├── DejaVuSans.ttf                   # Font Unicode thường nhúng vào PDF tiếng Việt
    └── DejaVuSans-Bold.ttf              # Font Unicode đậm nhúng vào PDF tiếng Việt
```

## 3. Luồng nghiệp vụ và các service khác

1. `POST /api/v1/projects/:projectId/analysis` → `AnalysisService.runAnalysis`: đi qua semaphore `AnalysisConcurrencyGuard` (`ANALYSIS_MAX_CONCURRENCY`, mặc định `1`, trần `8`; hết chỗ trả `429`), chặn sớm nếu `dataset.columnIssues.length > 0` hoặc `rowCount > ANALYSIS_MAX_ROWS` (mặc định `50000` — trả `413` trước khi đọc MongoDB); quét bản ghi qua `RECORD_QUERY_PORT`; tự suy vai trò cột (`inferColumnRoles`), tính `inputFingerprint`, DQ-01..DQ-04, thống kê mô tả, mất cân bằng, chuỗi thời gian, biểu đồ, `suspicions` và `cellevidences` (tối đa 20 dòng/cột, đã che PII), ma trận tương quan + VIF; lưu `AnalysisRun` + `AnalysisResult`, tạo `AiJob` `corr-v1` (`pending`), đánh dấu kết quả cũ `is_stale`, phát realtime và thông báo.
2. Hàng đợi AI `corr-v1`: `AiWorkerService` nhận job `pending` → `running` (lease 10 phút kèm heartbeat), kiểm tra `RESOURCE_GUARD_PORT`, gọi `AnalysisService.buildPromptForJob` (che PII, gắn khối few-shot từ `RagFewShotService`), gọi `LocalInferenceAdapter` (vLLM/Ollama), tách JSON (`extractJsonObject`) và nạp qua `AnalysisService.ingestAiResult` (`groundAiAssessment` đối chiếu chặt với ma trận tương quan & bảng VIF). Job cũ bị `retryJob` thay thế mang trạng thái `skipped` nên kết quả về trễ không bao giờ ghi đè job mới; lỗi tạm/JSON khi còn lượt trả về `pending` để thử lại, hết `AI_MAX_RETRIES` (mặc định `2`) đánh `failed` mã `AI_FAILED` và báo `ai_analysis_ready`.
3. `POST /api/v1/projects/:projectId/summary` → `AnalysisReportService.createSummary`: lấy lần chạy `succeeded` mới nhất, xếp hạng vấn đề DQ-01..DQ-04 theo mức ảnh hưởng (`impact.util.ts`, dùng phân rã `outlierBreakdown` cho DQ-04), cắt theo `top_n` (`resolveTopN`: mặc định `50`, tối đa `100`; khi gửi qua `RunAnalysisSchema` mặc định `top_n = 10`), đính kèm `suspicions`, `config_used`, `evidence_refs`, `recommendations`, `ai_section`, lưu vào `projectsaves` và đánh dấu các bản lưu trước `is_stale = true`.
4. `POST /api/v1/projects/:projectId/report` → `AnalysisReportService.requestReport`: tạo `ReportJob` `pending` (202) gắn với `ProjectSave` mới nhất. `ReportWorkerService` dựng PDF (`buildReportSections` + `buildReportPdfAsync` với `pdfkit`/font `DejaVuSans`, tối đa 500 dòng bằng chứng), tải lên `reports/${projectId}/${reportId}.pdf` trên Storage và đánh `succeeded`; job `running` hết lease 10 phút được nhận lại, đủ 3 lượt chuyển `failed` mã `REPORT_LEASE_EXPIRED`.

Các service khác trong module:
- [`ai-worker.service.ts`](./ai-worker.service.ts) (`AiWorkerService`): worker chạy nền (`AI_WORKER_ENABLED=true`, tắt khi `WORKER_MODE=api`, concurrency `1`) poll job `corr-v1`, duy trì lease/heartbeat, kiểm tra RAM qua `RESOURCE_GUARD_PORT`, gọi suy luận AI và nạp kết quả vào `AnalysisService.ingestAiResult`.
- [`report-worker.service.ts`](./report-worker.service.ts) (`ReportWorkerService`): worker chạy nền (`REPORT_WORKER_ENABLED=true`, tắt khi `WORKER_MODE=api`) nhận `ReportJob` theo lease, dựng báo cáo PDF tiếng Việt bằng `pdfkit` + `DejaVuSans` và tải lên Storage.
- [`rag-few-shot.service.ts`](./rag-few-shot.service.ts) (`RagFewShotService`): hiện thực `RAG_FEW_SHOT_PORT` (cơ chế T1) — sinh vector đặc trưng cục bộ (`embedText` theo `EMBEDDING_DIM`), truy vấn `fewshotexamples` theo workspace/ngôn ngữ/độ tin cậy/tuổi 180 ngày và xếp hạng cosine similarity cho prompt (`AI_RAG_ENABLED`).
- [`analysis-notifier.service.ts`](./analysis-notifier.service.ts) (`AnalysisNotifierService`): gửi thông báo `analysis_completed`, `analysis_failed` (summary chỉ nêu mã lỗi) và `ai_analysis_ready` tới `AnalysisRun.started_by` qua `dispatchNotificationViaPorts`, tự nuốt mọi lỗi để không ảnh hưởng luồng phân tích.

## 4. Method của `AnalysisService` và `AnalysisReportService`

### `AnalysisService` ([`analysis.service.ts`](./analysis.service.ts) — 6 method)

| Method | Mô tả |
|---|---|
| `runAnalysis(projectId, dto, userId?)` | Chạy phân tích DQ/thống kê/tương quan/VIF đồng bộ dưới `AnalysisConcurrencyGuard`, lưu kết quả, tạo `AiJob` `corr-v1` bất đồng bộ và phát sự kiện/thông báo. |
| `buildPromptForJob(jobId)` | Nạp kết quả hệ thống & bản ghi của `AiJob`, che mẫu PII theo vai trò cột, ghép khối RAG few-shot và dựng prompt `corr-v1`. |
| `ingestAiResult(jobId, raw, modelId?, actor?)` | Bỏ qua nếu job đã `skipped`; kiểm chứng grounding chặt (`groundAiAssessment`), cập nhật `AiJob` + `AnalysisResult`, phát `ai.job.status`, ghi audit `AI_RESULT_INGESTED` (khi có `actor`) và báo `aiFinished`. |
| `retryJob(jobId, actor?)` | Tạo `AiJob` `pending` mới (`attempt + 1`, không giới hạn số lần), chuyển job cũ sang `skipped` (`SUPERSEDED_BY_RETRY`) và ghi audit `AI_JOB_RETRIED` khi gọi qua HTTP. |
| `getJob(jobId)` | Trả trạng thái hiện tại của `AiJob` (`status`, `attempt`, `modelId`, `promptVersion`, `error`, `heartbeatAt`, `leaseExpiresAt`). |
| `getResult(projectId)` | Trả kết quả phân tích mới nhất của dự án (ẩn mảng `suspicions` nội bộ). |

### `AnalysisReportService` ([`analysis-report.service.ts`](./analysis-report.service.ts) — 5 method)

| Method | Mô tả |
|---|---|
| `createSummary(projectId)` | Tổng hợp và xếp hạng các vấn đề DQ từ lần chạy `succeeded` mới nhất, lưu `projectsaves` và đánh dấu các bản lưu cũ `is_stale = true`. |
| `getSummary(projectId)` | Lấy bản Tổng kết (`projectsaves`) mới nhất của dự án kèm cờ `isStale`. |
| `requestReport(projectId)` | Kiểm tra dự án đã có Tổng kết và tạo `ReportJob` `pending` để worker sinh PDF nền (trả `reportId`, `pollUrl`). |
| `getReportFileMeta(projectId, reportId)` | Kiểm tra trạng thái `ReportJob` thuộc dự án; trả tiến độ/lỗi hoặc metadata tải về khi đã `succeeded`. |
| `downloadReportFile(projectId, reportId)` | Xác nhận `ReportJob` đã `succeeded` và mở stream tải tệp PDF từ `STORAGE_PORT`. |

## 5. Route đầy đủ (10 route, 3 controller `@Controller()` bare)

Hệ thống tách 3 controller: [`analysis.controller.ts`](./analysis.controller.ts) (5 route), [`summary.controller.ts`](./summary.controller.ts) (2 route), [`report.controller.ts`](./report.controller.ts) (2 route).

| Phương thức | Đường dẫn đầy đủ | Bảo vệ | Mô tả |
|---|---|---|---|
| POST | `/api/v1/projects/:projectId/analysis` | JWT + `ProjectScopePolicyLoader` (`Execute`) | Chạy phân tích hệ thống đồng bộ + tạo `AiJob` `corr-v1` (201, ANALYSIS-02). |
| GET | `/api/v1/projects/:projectId/analysis/result` | JWT + `ProjectScopePolicyLoader` (`Read`) | Xem kết quả DQ + tương quan + VIF + nhận xét AI, kèm `jobId`/`pollUrl` của job AI mới nhất, không trả `suspicions` thô (ANALYSIS-03). |
| GET | `/api/v1/analyses/:analysisRunId/evidence-samples` | JWT + `AnalysisRunPolicyLoader` (`Read`) | Xem từng ô lỗi của một lần phân tích, lọc theo `findingId`/`kind`/`column`, phân trang con trỏ (`limit` 1–100); giá trị luôn đã che (ANALYSIS-04). |
| GET | `/api/v1/analysis/jobs/:jobId` | JWT + `AnalysisJobPolicyLoader` (`Read`) | Xem trạng thái AI job `corr-v1` (AI-01). |
| POST | `/api/v1/analysis/jobs/:jobId/retry` | JWT + `AnalysisJobPolicyLoader` (`Execute`) | Thử lại AI job, tạo job mới và đánh job cũ `skipped` (202, ghi audit `AI_JOB_RETRIED`). |
| POST | `/api/v1/analysis/jobs/:jobId/result` | JWT + `AnalysisJobPolicyLoader` + `can(Manage, 'all')` | Nạp kết quả AI thủ công đã grounding: chỉ SYS-ADMIN, trả `404` khi `NODE_ENV=production`, ghi audit `AI_RESULT_INGESTED` (worker gọi thẳng `AnalysisService.ingestAiResult`). |
| POST | `/api/v1/projects/:projectId/summary` | JWT + `ProjectScopePolicyLoader` (`Execute`) | Tạo Tổng kết từ kết quả phân tích mới nhất (201, SUMMARY-01). |
| GET | `/api/v1/projects/:projectId/summary` | JWT + `ProjectScopePolicyLoader` (`Read`) | Xem Tổng kết mới nhất của dự án (SUMMARY-01). |
| POST | `/api/v1/projects/:projectId/report` | JWT + `ProjectScopePolicyLoader` (`Execute`) | Yêu cầu sinh báo cáo PDF ở worker (202, REPORT-01). |
| GET | `/api/v1/projects/:projectId/report/:reportId/file` | JWT + `ProjectScopePolicyLoader` (`Read`) | Trả `202` kèm trạng thái khi PDF chưa xong; stream tệp PDF và ghi audit `REPORT_FILE_DOWNLOADED` khi đã `succeeded`. |

## 6. Bất biến và cấm kỵ

- Chặn quá tải: giới hạn phân tích đồng bộ đồng thời `ANALYSIS_MAX_CONCURRENCY` (mặc định `1`, trần `8`, trả `429`), giới hạn số dòng `ANALYSIS_MAX_ROWS` (mặc định `50000`, trả `413` trước khi đọc MongoDB), rào RAM cho worker AI (`AI_MIN_RAM_GB` mặc định `4`, `AI_RAM_GUARD_PERCENT` mặc định `90`) và trần số ô tương quan `MAX_CORRELATION_CELLS` (`10000000`).
- Gate lỗi tên cột: dataset còn `columnIssues` (`empty_name`, `whitespace_only`, `duplicate_name`) bị từ chối phân tích ngay đầu `runAnalysis`.
- Controller không import `pdfkit`; tệp PDF chỉ sinh ở `ReportWorkerService` rồi tải lên `STORAGE_PORT`.
- Không bao giờ ghi nội dung prompt hoặc phản hồi thô của AI ra log (chỉ log độ dài và thời gian chạy); mảng `suspicions` chỉ phục vụ Tổng kết/PDF, không trả ở `getResult` và không đưa vào prompt AI.
- `inputFingerprint` (`FINGERPRINT_VERSION = 2`) băm theo khóa cột bất biến `c{i}`, metadata cột (`name`, `originalName`, `dataType`, `isPii`) và cấu hình chạy; lần chạy hoặc Tổng kết mới tự đánh dấu các bản cũ `is_stale = true`.
- Thông báo qua `AnalysisNotifierService` → `dispatchNotificationViaPorts` không gửi email và tự nuốt mọi lỗi ngoại lệ để không bao giờ làm hỏng luồng phân tích; summary khi lỗi chỉ nêu mã lỗi.
- Chiều vector embedding RAG phải thống nhất giữa runtime và script migration (OPEN-FB-02): nguồn sự thật duy nhất là `DEFAULT_EMBEDDING_DIM` (`64`) trong `shared/domain/utils/embedding-dim.util.ts` (dùng chung cho `env.validation.ts`, `RagFewShotService.embeddingDim()`, `embedText()` và script `db:migrate:scrub-few-shot`).
- Module khác chỉ import qua [`index.ts`](./index.ts), không import sâu tệp nội bộ.

## 7. Test liên quan

[`corr-vif-ai.spec.ts`](./corr-vif-ai.spec.ts), `test/unit/analysis/` (`analysis-k6-notifications.spec.ts`, `embedding-dim-consistency.spec.ts`), `test/e2e/analysis-report-summary.e2e-spec.ts`, `test/k6/analysis-latency.js`.
