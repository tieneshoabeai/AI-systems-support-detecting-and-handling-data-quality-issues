/**
 * Public contract của module DATASETS.
 *
 * Các module khác chỉ được import qua file này (quy tắc CA8 — cross-module
 * import phải đi qua public contract), không import sâu vào file nội bộ của module.
 *
 * Module `datasets` SỞ HỮU collection `dataset_records` và schema Mongoose
 * tương ứng — vì vậy `RECORD_QUERY_PORT` (đọc bản ghi cho Virtual Grid)
 * cũng nằm ở đây, không nằm ở `data-view` (L2 — quy tắc R3/CA6).
 */
export {
  Dataset,
  type DatasetColumn,
  type DatasetColumnIssue,
  type DatasetColumnIssueType,
  type DatasetDelimiter,
  type DatasetFinding,
  type DatasetProps,
  type DatasetStatus,
  DATASET_REPOSITORY_PORT,
  type CreateDatasetInput,
  type DatasetRepositoryPort,
  type RecordInsertDoc,
  RECORD_QUERY_PORT,
  type ColumnStatsResult,
  type ColumnValuesResult,
  type DatasetColumnRef,
  type RecordFilter,
  type RecordFilterOperator,
  type RecordQueryInput,
  type RecordQueryPort,
  type RecordRow,
  type RecordSort,
  COLUMN_DATA_TYPES,
  stableColumnKey,
  type ColumnDataType,
  IMPORT_BATCH_SIZE,
  MAX_COLUMNS,
  MAX_FILE_BYTES,
  SAMPLE_ROWS_CAP,
  assertColumnLimit,
  assertCsvFile,
  assertFileSize,
  datasetNameFromFile,
  isCsvFile,
  storageKeyForDataset,
} from './datasets.types';
export { makeFinding, type DatasetFindingSeverity, type DatasetFindingType } from './finding.util';
export { coerceBoolean, isBlankValue } from './value-coercion.util';
export { DatasetPolicyLoader } from './dataset-policy.loader';
export { DatasetsService } from './datasets.service';
