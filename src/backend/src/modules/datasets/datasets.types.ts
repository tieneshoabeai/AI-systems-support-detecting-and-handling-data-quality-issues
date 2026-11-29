/** DATASETS — Types, entity, port (Template Simple). */
import { BaseEntity, type BaseEntityProps } from '../../shared/domain/entities';
import { ConflictError, ValidationError } from '../../shared/domain/errors';
import type { DatasetFinding } from './finding.util';

export const COLUMN_DATA_TYPES = ['string', 'number', 'boolean', 'date'] as const;

export type ColumnDataType = (typeof COLUMN_DATA_TYPES)[number];

export function stableColumnKey(index: number): string {
  return `c${index}`;
}

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const MAX_COLUMNS = 1000;

export const IMPORT_BATCH_SIZE = 5000;

export const SAMPLE_ROWS_CAP = 500;

export function isCsvFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.csv');
}

export function assertCsvFile(fileName: string): void {
  if (!isCsvFile(fileName)) {
    throw new Error(`Chi ho tro file .csv (nhan duoc: ${fileName})`);
  }
}

export function assertColumnLimit(columnCount: number): void {
  if (columnCount > MAX_COLUMNS) {
    throw new Error(`So cot vuot qua gioi han ${MAX_COLUMNS} (nhan duoc ${columnCount})`);
  }
}

export function assertFileSize(contentLength: number): void {
  if (contentLength > MAX_FILE_BYTES) {
    throw new Error(`File vuot qua gioi han ${MAX_FILE_BYTES} bytes`);
  }
}

export function datasetNameFromFile(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, '') || 'dataset';
}

export function storageKeyForDataset(datasetId: string): string {
  return `raw_files/${datasetId}.csv`;
}

export const DATASET_EVENTS = {
  INGESTED: 'dataset.ingested',
  FAILED: 'dataset.failed',
  RENAMED: 'dataset.renamed',
  /** GĐ4 — cờ PII của cột được bật/tắt (metadata, không phải nội dung dữ liệu). */
  PII_UPDATED: 'dataset.pii_updated',
} as const;

export type DatasetEventName = (typeof DATASET_EVENTS)[keyof typeof DATASET_EVENTS];

/**
 * DATASET — Aggregate root.
 *
 * **Vì sao cần entity thay vì `DatasetRecord` (interface trần)?**
 * Trước Bước 3, các invariant của dataset nằm rải rác ở handler/service:
 *   - `ingest-dataset-stream.handler.ts`: chỉ `.csv`, ≤ 50 MB, ≤ 1000 cột,
 *     phải có header, 1 dataset/project.
 *   - `rename-columns.handler.ts`: key `c{i}` bất biến, phải tính lại
 *     `columnIssues` sau khi đổi tên.
 *   - `reset-column-names.handler.ts`: tên hiển thị phải trở về `originalName`.
 *   - `delete-dataset.handler.ts`: xoá dataset phải gỡ cờ `hasDataset` ở project.
 *
 * Rủi ro: thêm use-case mới → dễ quên một trong các quy tắc trên.
 * Entity gom hết vào **một chỗ**, tự bảo vệ (Phần 5 §3.3).
 *
 * **Quy tắc bất di bất dịch:**
 *   1. State riêng tư + getter công khai — không có setter tự do.
 *   2. `static create()` (tạo mới) và `static reconstitute()` (dựng lại từ DB).
 *   3. Invariant kiểm tra trong entity, ném `DomainError` — **không** ném
 *      `HttpException` (Bước 2) và **không** ném `Error` trần.
 */

/** Trạng thái vòng đời dataset. */
export type DatasetStatus = 'INGESTING' | 'READY' | 'FAILED';

/**
 * Dấu phân cách cột được hỗ trợ.
 *
 * OPEN-05 (chốt 2026-11-19): **chỉ** phẩy cách. Hỗ trợ `;`/tab/`|` sẽ bắt buộc
 * phải **đoán** dấu phân cách (sniff) → mâu thuẫn với nguyên tắc "không tự
 * chuẩn hoá dữ liệu theo suy đoán".
 */
export type DatasetDelimiter = ',';

/** Loại lỗi tên cột phát hiện lúc suy luận schema. */
export type DatasetColumnIssueType = 'empty_name' | 'duplicate_name' | 'whitespace_only';

/** Độ dài tối đa của tên dataset (khớp `DatasetSchema.name.maxlength`). */
export const MAX_DATASET_NAME_LENGTH = 100;

/** Độ dài tối đa của tên hiển thị cột. */
export const MAX_COLUMN_NAME_LENGTH = 100;

/**
 * Phát hiện lỗi tên cột — **thuần**, dùng chung cho lúc suy luận schema và sau
 * khi đổi tên cột (mục 3.6.2 rule 2: `column_issues` phải được tính lại).
 *
 * So sánh trùng lặp **chính xác** (phân biệt hoa thường và khoảng trắng) —
 * khớp với `SchemaInferenceService.detectColumnIssues()` và UC-10 bước 1
 * ("không tự trim hay đổi hoa thường").
 */
export function detectColumnIssues(columns: ReadonlyArray<DatasetColumn>): DatasetColumnIssue[] {
  const issues: DatasetColumnIssue[] = [];
  const seen = new Map<string, number>();
  columns.forEach((c, i) => {
    if (c.name === '') {
      issues.push({ columnKey: c.key, issue: 'empty_name', message: `Cot ${c.key} co ten rong` });
    } else if (/^\s+$/.test(c.name)) {
      issues.push({
        columnKey: c.key,
        issue: 'whitespace_only',
        message: `Cot ${c.key} chi chua khoang trang`,
      });
    }
    const first = seen.get(c.name);
    if (first !== undefined && c.name !== '') {
      issues.push({
        columnKey: c.key,
        issue: 'duplicate_name',
        message: `Ten cot "${c.name}" bi trung (cot c${first} va ${c.key})`,
      });
    } else if (first === undefined) {
      seen.set(c.name, i);
    }
  });
  return issues;
}

/** Một cột của dataset — thuộc về aggregate. */
export interface DatasetColumn {
  /** Khoá cột ổn định theo vị trí: `c0`, `c1`, … (S21) — bất biến khi đổi tên. */
  key: string;
  /** Vị trí cột trong file gốc, ≥ 0. */
  index: number;
  /** Tên hiển thị (sửa được, mặc định = tên gốc). */
  name: string;
  dataType: ColumnDataType;
  /** Tên gốc từ file CSV — dùng cho Reset (M15). */
  originalName: string;
  missingCount: number;
  /** Cột được đánh dấu PII → luôn che trước khi đưa vào prompt AI. */
  isPii: boolean;
}

/** Lỗi tên cột — chặn phân tích cho tới khi hết lỗi. */
export interface DatasetColumnIssue {
  columnKey: string | null;
  issue: DatasetColumnIssueType;
  message: string;
}

/**
 * Phát hiện (finding) — mục **"Phát hiện"** trong metadata dataset.
 *
 * OPEN-03/04/05: vì dataset **bất biến** sau khi nạp, mọi vấn đề trong dữ liệu
 * đều được **báo cáo kèm vị trí lỗi cụ thể** thay vì cho phép sửa trực tiếp.
 */
export type { DatasetFinding } from './finding.util';

/** Props đầy đủ của aggregate dataset. */
export interface DatasetProps extends BaseEntityProps {
  projectId: string;
  workspaceId: string;
  name: string;
  originalFileName: string;
  fileFormat: 'csv';
  fileSizeBytes: number;
  fileChecksum: string;
  storageKey: string;
  rowCount: number;
  columnCount: number;
  columns: DatasetColumn[];
  columnIssues: DatasetColumnIssue[];
  /** Mục "Phát hiện" — vấn đề dữ liệu kèm vị trí lỗi cụ thể (OPEN-03/04/05). */
  findings?: DatasetFinding[];
  hasHeader: boolean;
  delimiter: DatasetDelimiter;
  currentVersion: number;
  status: DatasetStatus;
}

/**
 * Aggregate root `Dataset`.
 *
 * Đặc tính:
 *   - **Key cột bất biến** — `c{i}` theo vị trí, đổi tên hiển thị không đổi key.
 *   - **`status` vòng đời** — `INGESTING` → `READY` | `FAILED`.
 *   - **`columnIssues`** — lỗi tên cột (rỗng/trùng/chỉ whitespace); dataset có
 *     lỗi tên cột thì **chưa được phân tích** (UC-08/§3.25).
 */
export class Dataset extends BaseEntity<DatasetProps> {
  private constructor(props: DatasetProps) {
    super(props);
  }

  // ── Getters ──────────────────────────────────────────────────────────────

  get projectId(): string {
    return this.props.projectId;
  }

  get workspaceId(): string {
    return this.props.workspaceId;
  }

  get name(): string {
    return this.props.name;
  }

  get originalFileName(): string {
    return this.props.originalFileName;
  }

  get fileFormat(): 'csv' {
    return this.props.fileFormat;
  }

  get fileSizeBytes(): number {
    return this.props.fileSizeBytes;
  }

  get fileChecksum(): string {
    return this.props.fileChecksum;
  }

  /** Khoá lưu trữ trên R2 — **không** được lộ ra API (S14). */
  get storageKey(): string {
    return this.props.storageKey;
  }

  get rowCount(): number {
    return this.props.rowCount;
  }

  get columnCount(): number {
    return this.props.columnCount;
  }

  get columns(): ReadonlyArray<DatasetColumn> {
    return this.props.columns;
  }

  get columnIssues(): ReadonlyArray<DatasetColumnIssue> {
    return this.props.columnIssues;
  }

  /**
   * Mục "Phát hiện" — vấn đề dữ liệu kèm **vị trí lỗi cụ thể**.
   *
   * Dataset **bất biến** sau khi nạp (OPEN-03) ⇒ không sửa được ⇒ mọi vấn đề
   * đều phải được báo cáo ở đây để người dùng tự sửa file rồi nạp lại.
   */
  get findings(): ReadonlyArray<DatasetFinding> {
    return this.props.findings ?? [];
  }

  get hasHeader(): boolean {
    return this.props.hasHeader;
  }

  get delimiter(): DatasetDelimiter {
    return this.props.delimiter;
  }

  get currentVersion(): number {
    return this.props.currentVersion;
  }

  get status(): DatasetStatus {
    return this.props.status;
  }

  // ── Factory ──────────────────────────────────────────────────────────────

  /**
   * Tạo dataset mới (bước đầu của quy trình ingestion).
   *
   * Dataset mới luôn ở trạng thái `INGESTING` — chỉ khi upload & suy luận schema
   * thành công mới chuyển `READY` (`markReady()`), hoặc `FAILED` (`markFailed()`).
   *
   * Phát domain event `dataset.ingested` khi hoàn tất — không phát lúc tạo.
   */
  static create(props: {
    id: string;
    projectId: string;
    workspaceId: string;
    name: string;
    originalFileName: string;
    fileSizeBytes: number;
    storageKey: string;
    hasHeader?: boolean;
    delimiter?: DatasetDelimiter;
    now?: Date;
  }): Dataset {
    const now = props.now ?? new Date();
    return new Dataset({
      id: props.id,
      projectId: props.projectId,
      workspaceId: props.workspaceId,
      name: props.name,
      originalFileName: props.originalFileName,
      fileFormat: 'csv',
      fileSizeBytes: props.fileSizeBytes,
      fileChecksum: 'calculating...',
      storageKey: props.storageKey,
      rowCount: 0,
      columnCount: 0,
      columns: [],
      columnIssues: [],
      findings: [],
      hasHeader: props.hasHeader ?? true,
      delimiter: props.delimiter ?? ',',
      currentVersion: 1,
      status: 'INGESTING',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      version: 1,
    });
  }

  /**
   * Dựng lại dataset từ dữ liệu đã lưu — **không** phát event.
   */
  static reconstitute(props: DatasetProps): Dataset {
    return new Dataset({
      ...props,
      columns: props.columns.map((c) => ({ ...c })),
      columnIssues: props.columnIssues.map((i) => ({ ...i })),
      findings: (props.findings ?? []).map((f) => ({ ...f })),
    });
  }

  // ── Truy vấn ─────────────────────────────────────────────────────────────

  /** Cột theo key ổn định (`c{i}`). */
  columnByKey(key: string): DatasetColumn | undefined {
    return this.props.columns.find((c) => c.key === key);
  }

  /** Cột theo tên hiển thị. */
  columnByName(name: string): DatasetColumn | undefined {
    return this.props.columns.find((c) => c.name === name);
  }

  /** Dataset còn lỗi tên cột → chưa được phân tích (§3.25). */
  hasColumnIssues(): boolean {
    return this.props.columnIssues.length > 0;
  }

  /** Dataset đã sẵn sàng để phân tích. */
  isAnalyzable(): boolean {
    return this.props.status === 'READY' && !this.hasColumnIssues();
  }

  // ── Hành vi ──────────────────────────────────────────────────────────────

  /**
   * Kiểm tra tính hợp lệ của file trước khi ingest.
   *
   * Invariant (Phần 2 v11 §3.25/§3.31.2):
   *   - Chỉ `.csv` (M28/O34) → `ValidationError`.
   *   - ≤ 50 MB → `ValidationError`.
   *   - ≤ 1000 cột → `ValidationError`.
   *   - Phải có header → `ValidationError`.
   */
  assertIngestible(fileName?: string, contentLength?: number, columnCount?: number): void {
    const name = fileName ?? this.props.originalFileName;
    if (!isCsvFile(name)) {
      throw new ValidationError(`Chi ho tro file .csv (nhan duoc: ${name})`);
    }
    if (contentLength !== undefined && contentLength > MAX_FILE_BYTES) {
      throw new ValidationError(
        `File vuot qua gioi han ${MAX_FILE_BYTES} bytes (nhan duoc ${contentLength})`,
      );
    }
    const columns = columnCount ?? this.props.columnCount;
    if (columns > MAX_COLUMNS) {
      throw new ValidationError(
        `So cot vuot qua gioi han ${MAX_COLUMNS} (nhan duoc ${columns})`,
      );
    }
    if (columns === 0 && columnCount !== undefined) {
      throw new ValidationError('File CSV khong co header');
    }
  }

  /**
   * Ghi nhận kết quả suy luận schema + chuyển trạng thái `READY`.
   *
   * Invariant:
   *   - Chỉ dataset `INGESTING` mới được chuyển `READY` → `ConflictError`.
   *   - Số cột phải khớp `columnCount` → `ValidationError`.
   *
   * Phát domain event `dataset.ingested`.
   */
  markReady(params: {
    fileChecksum: string;
    fileSizeBytes: number;
    rowCount: number;
    columns: DatasetColumn[];
    columnIssues: DatasetColumnIssue[];
    /** Mục "Phát hiện" (OPEN-03/04/05) — mặc định rỗng. */
    findings?: DatasetFinding[];
  }): void {
    if (this.props.status !== 'INGESTING') {
      throw new ConflictError(
        `Chi dataset INGESTING moi co the chuyen sang READY (hien tai: ${this.props.status})`,
      );
    }
    if (params.columns.length > MAX_COLUMNS) {
      throw new ValidationError(
        `So cot vuot qua gioi han ${MAX_COLUMNS} (nhan duoc ${params.columns.length})`,
      );
    }
    // Key cột phải ổn định & đúng thứ tự vị trí (S21).
    params.columns.forEach((c, i) => {
      if (c.key !== stableColumnKey(i)) {
        throw new ValidationError(
          `Key cot phai on dinh theo vi tri (c${i}), nhan duoc: ${c.key}`,
          { reason: 'unstable_column_key', expected: stableColumnKey(i), actual: c.key },
        );
      }
    });

    this.props.fileChecksum = params.fileChecksum;
    this.props.fileSizeBytes = params.fileSizeBytes;
    this.props.rowCount = params.rowCount;
    this.props.columns = params.columns.map((c) => ({ ...c }));
    this.props.columnCount = params.columns.length;
    this.props.columnIssues = params.columnIssues.map((i) => ({ ...i }));
    this.props.findings = (params.findings ?? []).map((f) => ({ ...f }));    this.props.status = 'READY';
    this.props.updatedAt = new Date();
    this.addDomainEvent({
      eventType: DATASET_EVENTS.INGESTED,
      aggregateId: this.props.id,
      payload: {
        rowCount: params.rowCount,
        columnCount: params.columns.length,
        fileChecksum: params.fileChecksum,
      },
      occurredAt: this.props.updatedAt,
    });
  }

  /**
   * Đánh dấu ingestion thất bại.
   *
   * Phát domain event `dataset.failed`.
   */
  markFailed(reason?: string): void {
    this.props.status = 'FAILED';
    this.props.updatedAt = new Date();
    this.addDomainEvent({
      eventType: DATASET_EVENTS.FAILED,
      aggregateId: this.props.id,
      payload: reason ? { reason } : {},
      occurredAt: this.props.updatedAt,
    });
  }

  /**
   * Cập nhật danh sách lỗi tên cột (tính lại sau khi đổi tên cột).
   */
  setColumnIssues(issues: DatasetColumnIssue[]): void {
    this.props.columnIssues = issues.map((i) => ({ ...i }));
    this.props.updatedAt = new Date();
  }

  /**
   * Bật/tắt cờ PII cho một hoặc nhiều cột — GĐ4.
   *
   * **Đây KHÔNG phải sửa nội dung dữ liệu.** `isPii` là *metadata phân loại cột*,
   * nằm ngoài bản chụp dữ liệu — nên vẫn tuân thủ nguyên tắc bất biến
   * ("dữ liệu nạp vào như nào thì giữ nguyên như vậy").
   *
   * Invariant:
   *   - Key cột không tồn tại → `ValidationError`.
   *   - Không có cột nào thay đổi → `ValidationError` (payload rỗng về nghĩa).
   *
   * Phát domain event `dataset.pii_updated` để audit log ghi lại thay đổi.
   */
  setColumnPii(updates: Array<{ columnKey: string; isPii: boolean }>): void {
    if (updates.length === 0) {
      throw new ValidationError('Khong co cot nao duoc cap nhat');
    }
    const unknown = updates.find((u) => !this.columnByKey(u.columnKey));
    if (unknown) {
      throw new ValidationError(`Cot khong ton tai: ${unknown.columnKey}`, {
        reason: 'unknown_column_key',
        key: unknown.columnKey,
      });
    }
    const changed: Array<{ columnKey: string; isPii: boolean }> = [];
    for (const u of updates) {
      const col = this.columnByKey(u.columnKey);
      if (!col) continue;
      if (col.isPii === u.isPii) continue; // không đổi → bỏ qua
      col.isPii = u.isPii;
      changed.push({ columnKey: u.columnKey, isPii: u.isPii });
    }
    if (changed.length === 0) {
      throw new ValidationError('Khong co cot nao thay doi', {
        reason: 'no_column_changed',
      });
    }
    this.props.updatedAt = new Date();
    this.addDomainEvent({
      eventType: DATASET_EVENTS.PII_UPDATED,
      aggregateId: this.props.id,
      payload: { changes: changed },
      occurredAt: this.props.updatedAt,
    });
  }

  /** Bản chụp props — dùng cho mapper chuyển entity → persistence. */
  toProps(): DatasetProps {
    return {
      id: this.props.id,
      projectId: this.props.projectId,
      workspaceId: this.props.workspaceId,
      name: this.props.name,
      originalFileName: this.props.originalFileName,
      fileFormat: this.props.fileFormat,
      fileSizeBytes: this.props.fileSizeBytes,
      fileChecksum: this.props.fileChecksum,
      storageKey: this.props.storageKey,
      rowCount: this.props.rowCount,
      columnCount: this.props.columnCount,
      columns: this.props.columns.map((c) => ({ ...c })),
      columnIssues: this.props.columnIssues.map((i) => ({ ...i })),
      findings: (this.props.findings ?? []).map((f) => ({ ...f })),
      hasHeader: this.props.hasHeader,
      delimiter: this.props.delimiter,
      currentVersion: this.props.currentVersion,
      status: this.props.status,
      createdAt: this.props.createdAt,
      updatedAt: this.props.updatedAt,
      deletedAt: this.props.deletedAt ?? null,
      version: this.props.version,
    };
  }
}

/**
 * DATASET — Domain repository port (hexagonal chuẩn).
 * Application chỉ gọi qua port này. Không mongoose, không schema.
 *
 * **Bước 3 — Rich Domain Model:** port trả **entity** `Dataset` (không phải
 * record trần) → handler có thể gọi hành vi của entity để kiểm tra invariant
 * trước khi ghi.
 */

export const DATASET_REPOSITORY_PORT = Symbol('DatasetRepositoryPort');
/** Dữ liệu tạo dataset mới — repository map sang document. */
export interface CreateDatasetInput {
  id: string;
  projectId: string;
  workspaceId: string;
  name: string;
  originalFileName: string;
  fileFormat: 'csv';
  fileSizeBytes: number;
  fileChecksum: string;
  storageKey: string;
  rowCount: number;
  columnCount: number;
  columns: DatasetColumn[];
  columnIssues: DatasetColumnIssue[];
  /** Mục "Phát hiện" (OPEN-03/04/05). */
  findings?: DatasetFinding[];
  hasHeader: boolean;
  delimiter: ',';
  currentVersion: number;
  status: 'INGESTING' | 'READY' | 'FAILED';
}

export interface RecordInsertDoc {
  datasetId: string;
  rowIndex: number;
  props: Record<string, unknown>;
}

export interface DatasetRepositoryPort {
  create(data: CreateDatasetInput): Promise<Dataset>;
  findById(id: string): Promise<Dataset | null>;
  findByProject(projectId: string): Promise<Dataset | null>;
  updateById(
    id: string,
    update: Partial<CreateDatasetInput> & Record<string, unknown>,
  ): Promise<Dataset | null>;
  bulkInsertRecords(records: RecordInsertDoc[]): Promise<number>;
  /**
   * Xóa **cứng** toàn bộ bản ghi của một dataset (không đánh dấu dataset).
   *
   * Dùng trong luồng cleanup khi ingestion thất bại: bản ghi đã ghi ngoài
   * transaction (vượt trần 16 MB) nên phải xóa tay, còn dataset được giữ lại
   * ở trạng thái `FAILED` để tra cứu.
   */
  deleteRecordsByDataset(datasetId: string): Promise<number>;
  softDeleteDatasetWithRecords(datasetId: string): Promise<boolean>;
  /**
   * Cascade — soft-delete dataset **thuộc project** đã xóa, kèm xóa bản ghi.
   *
   * Dùng bởi consumer của event `PROJECT_DELETED` (module `datasets` sở hữu
   * collection `datasets` + `dataset_records`).
   *
   * Trả về danh sách dataset đã bị xóa (kèm `fileSizeBytes` để trừ dung lượng
   * đã dùng của workspace).
   */
  softDeleteByProject(projectId: string): Promise<Array<{ id: string; fileSizeBytes: number }>>;
  /**
   * Lấy dataset **đã bị xóa mềm** của một project — dùng để **hoàn tất**
   * việc dọn file R2 khi lần cascade trước đã soft-delete nhưng xóa file
   * thất bại (R2 down) ⇒ event được retry.
   *
   * Vì sao cần method riêng:
   * `softDeleteByProject()` chỉ trả về dataset **còn sống**. Sau khi
   * soft-delete thành công, lần retry tiếp theo sẽ trả về mảng rỗng ⇒
   * không bao giờ xóa lại file R2 ⇒ **rò rỉ dung lượng vĩnh viễn**.
   * Method này trả về cả dataset đã xóa mềm (mọi trạng thái) để lần retry
   * biết chính xác file nào cần dọn.
   */
  listAllByProjectIncludingDeleted(
    projectId: string,
  ): Promise<
    Array<{
      id: string;
      fileSizeBytes: number;
      storageKey: string;
      deleted: boolean;
      /** Đã giải phóng dung lượng workspace hay chưa (cờ idempotent). */
      storageReleased: boolean;
    }>
  >;
  /**
   * Đánh dấu dataset **đã giải phóng dung lượng** của workspace — cờ
   * idempotent để việc trừ `storage_used` chỉ xảy ra đúng một lần.
   *
   * Trả về `true` nếu lần gọi này là lần **đầu tiên** đánh dấu (⇒ caller
   * được phép trừ `storage_used`), `false` nếu đã đánh dấu rồi (⇒ caller
   * **không** được trừ lần nữa).
   */
  markStorageReleased(datasetId: string): Promise<boolean>;
}

/**
 * DATASETS — Domain port truy vấn bản ghi (Virtual Grid).
 *
 * Vì sao port này thuộc `datasets` chứ không phải `data-view`? (L2 — quy tắc R3/CA6)
 * -----------------------------------------------------------------------------
 * Collection `dataset_records` và schema Mongoose `DatasetRecordSchema` được
 * **sở hữu** bởi bounded context `datasets`. Module `data-view` và `analysis`
 * chỉ cần ĐỌC bản ghi — nếu chúng tự khai báo `MongooseModule.forFeature([
 * { name: 'DatasetRecord', schema: DatasetRecordSchema }])` và import schema
 * chéo module thì chúng sẽ phụ thuộc trực tiếp vào cấu trúc lưu trữ của
 * module khác (vi phạm CA6) và có thể ghi bẩn collection khi schema lệch phiên bản.
 *
 * → Vì vậy: schema + adapter nằm trong `datasets`; module khác chỉ inject
 * `RECORD_QUERY_PORT` qua public contract `modules/datasets/index.ts`.
 */

export const RECORD_QUERY_PORT = Symbol('RecordQueryPort');

export interface DatasetColumnRef {
  key: string;
  name: string;
  originalName: string;
  dataType: 'string' | 'number' | 'boolean' | 'date';
}

export interface RecordRow {
  rowIndex: number;
  props: Record<string, unknown>;
}

export type RecordFilterOperator =
  | 'equals'
  | 'notEquals'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'endsWith'
  | 'greaterThan'
  | 'greaterThanOrEqual'
  | 'lessThan'
  | 'lessThanOrEqual'
  | 'between'
  | 'in'
  | 'isEmpty'
  | 'isNotEmpty';

export interface RecordFilter {
  column: string;
  operator: RecordFilterOperator;
  value?: unknown;
}

export interface RecordSort {
  column: string;
  order: 'asc' | 'desc';
}

export interface RecordQueryInput {
  filters: RecordFilter[];
  sort: RecordSort[];
  search?: { columns: string[]; value: string };
  cursor?: string;
  limit?: number;
}

export interface ColumnStatsResult {
  columnKey: string;
  columnName: string;
  totalRecords: number;
  nullCount: number;
  missingRatio: number;
  min?: number;
  max?: number;
  average?: number;
  histogram: { bucketStart: number; bucketEnd: number; count: number }[];
}

/**
 * Tập giá trị của **một cột** để dựng biểu đồ (GĐ6).
 *
 * `null` trong `values` = giá trị thiếu (thiếu hoặc không đọc được).
 */
export interface ColumnValuesResult {
  columnKey: string;
  values: unknown[];
  /** Tổng số bản ghi của dataset (kể cả bản ghi bị cắt bởi `limit`). */
  totalRecords: number;
  /** Số bản ghi thực sự được đọc (có thể < `totalRecords` nếu bị giới hạn). */
  sampledRecords: number;
  /** `true` khi bị giới hạn → số liệu biểu đồ là trên **mẫu**, không phải toàn bộ. */
  truncated: boolean;
}

export interface RecordQueryPort {
  listAllRecords(datasetId: string): Promise<RecordRow[]>;
  resolveColumnKey(column: string, keys: string[], names: string[]): string | null;
  listRecords(
    datasetId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<{ items: RecordRow[]; hasMore: boolean }>;
  /**
   * Lọc + sắp xếp + phân trang keyset.
   *
   * `input.cursor` phải do chính hàm này sinh ra (`nextCursor`) với **cùng** `sort`;
   * cursor hỏng / sinh từ sort khác → `ValidationError` (Phần 7 v13 mục 3.23).
   * `nextCursor` (thêm ở v13) mang giá trị sort đã ép kiểu phía MongoDB của dòng cuối —
   * `null` khi hết dữ liệu.
   */
  queryRecords(
    datasetId: string,
    input: RecordQueryInput,
    columns: DatasetColumnRef[],
  ): Promise<{ items: RecordRow[]; hasMore: boolean; nextCursor?: string | null }>;
  /**
   * Thống kê một cột. `dataType` (thêm ở v13, tuỳ chọn): khi khác `number` thì
   * bỏ qua phần thống kê số (min/max/average/histogram) để không tốn aggregation.
   */
  getColumnStats(
    datasetId: string,
    columnKey: string,
    dataType?: ColumnDataType,
  ): Promise<ColumnStatsResult>;
  /**
   * GĐ6 — đọc **giá trị của một cột** để dựng biểu đồ (histogram / box plot /
   * biểu đồ cột phân loại).
   *
   * Vì sao không dùng `listAllRecords()`: hàm đó tải **toàn bộ** bản ghi kèm
   * mọi cột → peak-RAM rất lớn với dataset lớn (xem GĐ0). Ở đây chỉ đọc
   * **một** cột (`$project`), và có `limit` để chặn.
   *
   * Giá trị được ép kiểu theo `dataType` phía server (`$convert`) → cột `number`
   * lưu chuỗi (dữ liệu cũ) vẫn tính đúng. Mẫu đọc theo `row_index` tăng dần.
   *
   * `knownTotal` (thêm ở v13, tuỳ chọn): tổng số bản ghi đã biết — truyền vào để
   * không `countDocuments` lặp lại khi đọc nhiều cột của cùng dataset.
   */
  getColumnValues(
    datasetId: string,
    columnKey: string,
    dataType: ColumnDataType,
    limit: number,
    knownTotal?: number,
  ): Promise<ColumnValuesResult>;

  /**
   * GĐ6-PERF — đọc giá trị của **nhiều cột trong một lần quét** (batch).
   *
   * Vì sao cần: `getChartData()` dựng biểu đồ cho **mọi cột** của dataset.
   * Gọi `getColumnValues()` lặp tạo N aggregation, mỗi cái một full scan
   * `dataset_records` (50k dòng × 8 cột ⇒ p95 ~40s, đo được bằng k6).
   * Batch gộp tất cả cột vào **một** `$project` ⇒ chỉ 1 lần quét.
   *
   * Cùng ngữ nghĩa với `getColumnValues()` cho từng cột (ép kiểu `$convert`
   * theo `dataType`, `null` = thiếu, `limit` áp dụng cho toàn bộ lô).
   */
  getColumnValuesBatch(
    datasetId: string,
    columns: { columnKey: string; dataType: ColumnDataType }[],
    limit: number,
  ): Promise<{ columnKey: string; values: unknown[]; totalRecords: number }[]>;
}

/**
 * DATASETS — Kiểu dữ liệu tầng application (input/output contract).
 *
 * Tách ra khỏi service gốc khi áp dụng §3.10 Command/Query pattern.
 * Không import HTTP, không import infrastructure.
 */

export interface UpdateDatasetInput {
  name?: string;
}

export interface RenameColumnItemInput {
  key: string;
  name: string;
}

export interface RenameColumnsInput {
  columns: RenameColumnItemInput[];
}
