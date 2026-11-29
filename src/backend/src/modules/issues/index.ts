/**
 * Public contract của module ISSUES.
 *
 * Các module khác chỉ được import qua file này (quy tắc CA8 — cross-module
 * import phải đi qua public contract), không import sâu vào file nội bộ của module.
 */
export {
  ISSUE_REPORT_REPOSITORY_PORT,
  type CreateIssueRecord,
  type IssueAttachment,
  type IssueContext,
  type IssueListQuery,
  type IssueReport,
  type IssueReportRepositoryPort,
  type UpdateIssueByUserInput,
  IssueReport as IssueReportEntity,
  MAX_ATTACHMENT_FILENAME_LENGTH,
  MAX_ATTACHMENT_SIZE_BYTES,
  MAX_ISSUE_DESCRIPTION_LENGTH,
  MAX_ISSUE_TITLE_LENGTH,
  type IssueReportProps,
  ALLOWED_ISSUE_TRANSITIONS,
  ISSUE_STATUSES,
  USER_EDITABLE_ISSUE_STATUSES,
  assertAllowedIssueTransition,
  isAllowedIssueTransition,
  isUserEditableIssueStatus,
  type IssueStatus,
  ISSUE_TYPES,
  type IssueType,
} from './issues.types';
export { IssuesService } from './issues.service';
