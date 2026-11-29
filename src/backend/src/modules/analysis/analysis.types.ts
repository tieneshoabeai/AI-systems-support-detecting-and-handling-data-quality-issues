/** ANALYSIS — Types, entity, port (Template Simple). */
export type AiEngine = 'vllm' | 'ollama';

export interface InferenceRequest {
  prompt: string;
  timeoutMs: number;
  modelId: string | null;
}

export interface InferenceResponse {
  text: string;
  modelId: string | null;
  durationMs: number;
}

export abstract class AiInferencePort {
  abstract readonly engine: AiEngine;
  abstract complete(req: InferenceRequest): Promise<InferenceResponse>;
}

/**
 * Tanh JSON object dau tien khoi text model tra ve (model co the kem prose).
 * Tra null khi khong tim duoc JSON parse duoc.
 */
export function extractJsonObject(text: string): unknown {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      // roi xuong quet sau hon
    }
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

/**
 * Port kiểm soát tài nguyên cho hàng đợi AI.
 *
 * Yêu cầu (Phần 12 v8 §3.15.4 + §3.9):
 *  - Nếu RSS của engine vượt 85% RAM máy → **tạm dừng nhận job AI mới**.
 *  - Nếu RAM khả dụng < `AI_MIN_RAM_GB` (mặc định 12 GB) → **tạm dừng nhận job AI mới**.
 *
 * Mục đích: trên VPS 15 GB, engine suy luận và API dùng chung RAM. Không có cơ chế
 * này, một đợt suy luận dài sẽ OOM và làm sập API.
 *
 * Khai báo dưới dạng port trong `analysis.types.ts`: `AiWorkerService` chỉ biết port,
 * còn việc đọc `/proc` nằm ở `SystemResourceGuardAdapter` (`system-resource-guard.adapter.ts`).
 */
export interface ResourceGuardStatus {
  /** true khi không được nhận job AI mới. */
  blocked: boolean;
  /** Lý do chặn (rỗng nếu không chặn). */
  reason: string;
  /** RAM khả dụng (bytes). */
  availableBytes: number;
  /** Tổng RAM máy (bytes). */
  totalBytes: number;
  /** RSS của engine suy luận (bytes). */
  engineRssBytes: number;
}

export abstract class ResourceGuardPort {
  /** Kiểm tra tài nguyên hiện tại. */
  abstract check(): ResourceGuardStatus;

  /** true nếu được phép nhận job AI mới. */
  abstract canAcceptAiJob(): boolean;

  /** Lý do cụ thể khi bị chặn (để ghi log/ghi vào job). */
  abstract blockReason(): string | null;
}

/** Token DI cho `ResourceGuardPort`. */
export const RESOURCE_GUARD_PORT = Symbol('RESOURCE_GUARD_PORT');

/**
 * ANALYSIS — Repository port (`analysis.types.ts`).
 * Gop moi persistence ma Analysis/Summary/Report/AiWorker/RagFewShot can.
 * Cac service chi goi qua port nay, khong cham Mongoose.
 */

export const ANALYSIS_REPOSITORY_PORT = Symbol('AnalysisRepositoryPort');

export interface AnalysisRunRecord {
  _id?: unknown;
  id: string;
  projectId: string;
  workspaceId: string;
  datasetId: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  inputFingerprint: string;
  config: Record<string, unknown>;
  startedBy: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  durationMs: number | null;
  error: { code: string; message: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CorrelationMatrixShape {
  method: 'pearson' | 'spearman';
  columns: string[];
  cells: Array<{ colA: string; colB: string; coef: number | null; kind: string; n: number; totalScanned: number; missingAOnly: number; missingBOnly: number; missingBoth: number; computable: boolean; reason: string | null }>;
  notes?: unknown;
  excludedColumns?: Array<{ column: string; reason: string }>;
  totalScanned?: number;
}
export interface VifShape {
  columns: string[];
  rows: Array<{ column: string; vif: number | null; flag: 'ok' | 'review' | 'high'; computable: boolean; reason: string | null }>;
  commonN: number;
  totalScanned: number;
  commonNRate: number | null;
  lossWarning: string | null;
  excluded: Array<{ column: string; reason: string }>;
}
export interface AnalysisResultRecord {
  id: string;
  analysisRunId: string;
  projectId: string;
  datasetId?: string | null;
  inputFingerprint: string;
  dqSummary?: unknown;
  /** alias snake_case cu */
  dq_summary?: unknown;
  dq05?: unknown;
  descriptive?: unknown;
  correlation?: CorrelationMatrixShape | null;
  /** alias cu cho correlation */
  correlationMatrix?: CorrelationMatrixShape | null;
  vif?: VifShape | null;
  imbalance?: unknown;
  temporal?: unknown;
  /** alias cu cho temporal */
  timeAnalysis?: unknown;
  evidenceSummary?: unknown;
  aiCorrelationAssessment?: unknown;
  /** GĐ9 — vai trò cột suy ra được (identifier / text / datetime / measure…). */
  columnRoles?: unknown;
  /** Biểu đồ tần suất/phân phối theo cột (dùng cho phụ lục A của PDF). */
  charts?: unknown;
  /** GĐ2 — nhóm Nghi vấn (chỉ dùng nội bộ cho Tổng kết/PDF). */
  suspicions?: unknown;
  isStale: boolean;
  staleReason?: string | null;
  createdAt: Date;
  updatedAt?: Date;
}

export interface AiJobRecord {
  id: string;
  analysisRunId?: string | null;
  projectId?: string | null;
  datasetId?: string | null;
  inputFingerprint?: string | null;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';
  attempt: number;
  modelId?: string | null;
  promptVersion?: string | null;
  prompt?: string | null;
  result?: Record<string, unknown> | null;
  error?: { code: string; message: string; retryable?: boolean } | null;
  startedAt?: Date | null;
  finishedAt?: Date | null;
  durationMs?: number | null;
  heartbeatAt?: Date | null;
  leaseExpiresAt?: Date | null;
  // snake aliases cu
  analysis_run_id?: unknown;
  project_id?: unknown;
  dataset_id?: unknown;
  model_id?: string | null;
  prompt_version?: string | null;
  heartbeat_at?: Date | null;
  lease_expires_at?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectSaveRecord {
  id: string;
  projectId: string;
  workspaceId?: string;
  analysisRunId: string | null;
  analysisResultId?: string | null;
  inputFingerprint: string;
  summary: Record<string, unknown>;
  isStale: boolean;
  createdAt: Date;
  updatedAt?: Date;
}

export interface ReportJobRecord {
  id: string;
  projectId: string;
  workspaceId?: string;
  projectSaveId: string | null;
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  storageKey?: string | null;
  fileSizeBytes?: number | null;
  error?: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface FewShotExampleRecord {
  id: string;
  workspaceId: string;
  projectId?: string | null;
  errorType: string;
  columnTraits?: string;
  description: string;
  label: string;
  trustScore: number;
  agreementCount: number;
  embedding: number[];
  language?: string | null;
  createdAt: Date;
  updatedAt?: Date;
}

export interface CellEvidenceRecord {
  analysisRunId: string;
  column: string;
  rowIndex: number;
  reason?: string | null;
  /** Loại bằng chứng: missing / duplicate / invalid_type / outlier. */
  kind?: string;
  /** Giá trị đã che PII (null với bằng chứng "thiếu"). */
  valueMasked?: string | null;
}

export type CellEvidenceSampleKind = 'missing' | 'duplicate' | 'invalid_type' | 'outlier';

export interface CellEvidenceSampleRecord extends CellEvidenceRecord {
  id: string;
  kind: CellEvidenceSampleKind;
}

export interface FindEvidenceSamplesParams {
  runId: string;
  kind?: CellEvidenceSampleKind;
  column?: string;
  /** Con trỏ: chỉ lấy bằng chứng có `_id` lớn hơn. */
  afterId?: string;
  limit: number;
}

export interface AnalysisRepositoryPort {
  create(data: Partial<AnalysisRunRecord> & Record<string, unknown> & { projectId: string; workspaceId: string; datasetId: string }): Promise<AnalysisRunRecord>;
  findById(id: string): Promise<AnalysisRunRecord | null>;
  updateById(id: string, update: Partial<AnalysisRunRecord> & Record<string, unknown>): Promise<AnalysisRunRecord | null>;
  findRunByFingerprint(fingerprint: string): Promise<AnalysisRunRecord | null>;
  findLatestRunByProject(projectId: string): Promise<AnalysisRunRecord | null>;
  saveResult(doc: Partial<AnalysisResultRecord> & Record<string, unknown>): Promise<AnalysisResultRecord>;
  findResultByRun(runId: string): Promise<AnalysisResultRecord | null>;
  updateResultById(id: string, update: Record<string, unknown>): Promise<AnalysisResultRecord | null>;
  markResultsStale(projectId: string, keepRunId: string, reason: string): Promise<unknown>;
  createJob(doc: Partial<AiJobRecord> & Record<string, unknown>): Promise<AiJobRecord>;
  findJobById(id: string): Promise<AiJobRecord | null>;
  findLatestJobByRun(runId: string): Promise<AiJobRecord | null>;
  updateJobById(id: string, update: Record<string, unknown>): Promise<AiJobRecord | null>;
  claimPendingJob(leaseMs?: number): Promise<AiJobRecord | null>;
  skipStaleJobs(leaseMs?: number): Promise<unknown>;
  heartbeatJob(id: string, leaseMs?: number): Promise<AiJobRecord | null>;
  insertEvidences(docs: Partial<CellEvidenceRecord>[]): Promise<number>;
  countEvidencesByRun(runId: string): Promise<number>;
  findEvidencesByRun(runId: string, limit?: number): Promise<CellEvidenceRecord[]>;
  findEvidenceSamples(params: FindEvidenceSamplesParams): Promise<CellEvidenceSampleRecord[]>;
  createSave(doc: Partial<ProjectSaveRecord> & Record<string, unknown> & { projectId: string }): Promise<ProjectSaveRecord>;
  findLatestSaveByProject(projectId: string): Promise<ProjectSaveRecord | null>;
  /** Tìm đúng bản Tổng kết theo id (worker PDF phải dùng bản đã yêu cầu). */
  findSaveById(id: string): Promise<ProjectSaveRecord | null>;
  markSavesStale(projectId: string, keepId: string): Promise<unknown>;
  createReportJob(doc: Partial<ReportJobRecord> & Record<string, unknown> & { projectId: string }): Promise<ReportJobRecord>;
  findReportById(id: string): Promise<ReportJobRecord | null>;
  updateReportById(id: string, update: Record<string, unknown>): Promise<ReportJobRecord | null>;
  /** Đợt K / K5 — nhận job PDF kèm lease (ms); nhận lại cả job `running` hết lease. */
  claimPendingReport(leaseMs?: number): Promise<ReportJobRecord | null>;
  saveFewShotExample(doc: Partial<FewShotExampleRecord> & Record<string, unknown>): Promise<FewShotExampleRecord>;
  enforceFewShotCap(cap?: number): Promise<number>;
  findFewShotCandidates(params: { workspaceId: string; errorType?: string; language?: string; minTrustScore: number; maxAgeDays: number; limit: number }): Promise<FewShotExampleRecord[]>;
  findDuplicateExample(params: { workspaceId: string; errorType: string; description: string; label: string }): Promise<FewShotExampleRecord | null>;
  updateFewShotTrust(id: string, update: { agreementCount: number; trustScore: number; embedding: number[] }): Promise<FewShotExampleRecord | null>;
  countFewShotExamples(workspaceId: string): Promise<number>;
}

/**
 * ANALYSIS — Facade port (driving port) cho cơ chế RAG few-shot.
 *
 * Vì sao cần (L3a — quy tắc R2):
 * Module `feedback` KHÔNG được import trực tiếp `RagFewShotService`
 * (service nội bộ của module `analysis`). Module `analysis` **sở hữu**
 * hợp đồng này, export qua `modules/analysis/index.ts` (public contract — L4/R6)
 * và bind token tới `RagFewShotService` trong `AnalysisModule`.
 *
 * Hợp đồng chỉ gồm các hàm thuần/cục bộ mà `feedback` thực sự cần:
 *   - `embedQueryText`  : vector hoá văn bản truy vấn (cục bộ, deterministic).
 *   - `buildQueryText`   : ghép chuỗi truy vấn chuẩn.
 *   - `buildFewShotBlockFromText` : dựng khối "Các trường hợp đã biết" cho prompt.
 */
export const RAG_FEW_SHOT_PORT = Symbol('RagFewShotPort');

export interface RagFewShotPort {
  /** Vector hoá văn bản truy vấn (embedding cục bộ, không gọi API ngoài). */
  embedQueryText(text: string): number[];
  /** Ghép chuỗi truy vấn chuẩn dùng để tìm mẫu tương tự. */
  buildQueryText(errorType: string, columnTraits: string, description: string): string;
  /** Dựng khối few-shot từ văn bản (rỗng nếu RAG bị tắt). */
  buildFewShotBlockFromText(params: {
    workspaceId: string;
    queryText: string;
    errorType?: string;
    language?: string;
  }): Promise<string>;
}

/**
 * ANALYSIS — Kiểu dữ liệu đầu vào cho `AnalysisService.runAnalysis`.
 *
 * Tách khỏi DTO HTTP để `AnalysisService` không phụ thuộc controller.
 *
 * OPEN-06 — Không còn "cấu hình cột phân tích" thủ công: cột đo / phân loại /
 * thời gian / nhãn được **tự suy luận** từ schema + tên cột. Body chỉ còn
 * tham số phương pháp.
 */

export interface RunAnalysisInput {
  correlation_method: 'pearson' | 'spearman';
  outlier_method: 'iqr' | 'modified_zscore' | 'both';
  top_n: number;
  /** Top N giá trị phổ biến của cột phân loại (biểu đồ + phụ lục A của PDF). */
  chart_top_n?: number;
}
