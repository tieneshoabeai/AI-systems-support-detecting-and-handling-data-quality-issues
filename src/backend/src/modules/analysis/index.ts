/**
 * Public contract của module ANALYSIS.
 *
 * Các module khác chỉ được import qua file này (quy tắc CA8 — cross-module
 * import phải đi qua public contract), không import sâu vào file nội bộ của module.
 */
export {
  ANALYSIS_REPOSITORY_PORT,
  type AiJobRecord,
  type AnalysisRepositoryPort,
  type AnalysisResultRecord,
  type AnalysisRunRecord,
  type CellEvidenceRecord,
  type CellEvidenceSampleKind,
  type CellEvidenceSampleRecord,
  type FindEvidenceSamplesParams,
  type CorrelationMatrixShape,
  type FewShotExampleRecord,
  type ProjectSaveRecord,
  type ReportJobRecord,
  type VifShape,
  RAG_FEW_SHOT_PORT,
  type RagFewShotPort,
} from './analysis.types';
export { MAX_CORRELATION_CELLS, exceedsCardinalityGuard } from './correlation.util';
export {
  DEFAULT_MAX_AGE_DAYS,
  DEFAULT_MIN_TRUST_SCORE,
  DEFAULT_TOP_K,
  KNOWN_ERROR_TYPES,
  MAX_FEW_SHOT_STORE,
  computeTrustScore,
  embedText,
  extractErrorType,
  isEligibleForStore,
  mapFeedbackLabelToExampleLabel,
  normalizeExample,
  rankFewShot,
  renderFewShotBlock,
  stripIdentifiers,
  type FewShotExample,
  type RagQuery,
} from './rag-few-shot.util';
export { AnalysisReportService } from './analysis-report.service';
export { AnalysisService } from './analysis.service';
export { AnalysisJobPolicyLoader } from './analysis-job-policy.loader';
export { AnalysisRunPolicyLoader } from './analysis-run-policy.loader';
