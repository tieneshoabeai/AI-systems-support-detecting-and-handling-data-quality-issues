/**
 * Auto-generated — xem `scripts/generate-test-handlers.py`.
 *
 * Map: tên method (như service cũ) → Handler class tương ứng,
 * dùng cho unit test khi service đã được tách theo Command/Query pattern.
 *
 * Tên class được alias theo module để tránh trùng giữa các module
 * (vd. `RevokeSessionHandler` tồn tại ở cả `auth` và `users`).
 */

// -------------------- analysis --------------------
import { AnalysisService } from '../../src/modules/analysis/analysis.service';
import { AnalysisReportService } from '../../src/modules/analysis/analysis-report.service';
import { AuditService as AuditLogHandler } from '../../src/modules/audit/audit.service';
import { AuthService } from '../../src/modules/auth/auth.service';
import {
  DataViewService as DataViewDataViewService,
} from '../../src/modules/data-view/data-view.service';
import { DatasetsService } from '../../src/modules/datasets/datasets.service';
import {
  FeedbackService as FeedbackFeedbackService,
} from '../../src/modules/feedback/feedback.service';
import { IssuesService } from '../../src/modules/issues/issues.service';
import {
  NotificationsService as NotificationsNotificationsService,
} from '../../src/modules/notifications/notifications.service';
import {
  OverviewService as OverviewOverviewService,
} from '../../src/modules/overview/overview.service';
import { ProjectsService } from '../../src/modules/projects/projects.service';
import { UsersService } from '../../src/modules/users/users.service';
import { WorkspacesService } from '../../src/modules/workspaces/workspaces.service';











export const analysisHandlers = {
  buildPromptForJob: AnalysisService,
  createSummary: AnalysisReportService,
  downloadReportFile: AnalysisReportService,
  getJob: AnalysisService,
  getReportFileMeta: AnalysisReportService,
  getResult: AnalysisService,
  getSummary: AnalysisReportService,
  ingestAiResult: AnalysisService,
  requestReport: AnalysisReportService,
  retryJob: AnalysisService,
  runAnalysis: AnalysisService,
} as const;

// -------------------- audit --------------------


export const auditHandlers = {
  log: AuditLogHandler,
} as const;

// -------------------- auth --------------------











export const authHandlers = {
  changePassword: AuthService,
  forgotPassword: AuthService,
  getSessionById: AuthService,
  getSessions: AuthService,
  login: AuthService,
  logout: AuthService,
  refreshAccessToken: AuthService,
  register: AuthService,
  resetPassword: AuthService,
  revokeSession: AuthService,
} as const;

// -------------------- data-view --------------------


export const dataviewHandlers = {
  getChartData: DataViewDataViewService,
  getColumnStats: DataViewDataViewService,
  getRecords: DataViewDataViewService,
  queryRecords: DataViewDataViewService,
} as const;

// -------------------- datasets --------------------








export const datasetsHandlers = {
  deleteDataset: DatasetsService,
  downloadDatasetFile: DatasetsService,
  getDatasetById: DatasetsService,
  getDatasetByProjectId: DatasetsService,
  getDatasetSchema: DatasetsService,
  ingestDatasetStream: DatasetsService,
  mapPropsToOriginalNames: DatasetsService,
} as const;

// -------------------- feedback --------------------


export const feedbackHandlers = {
  aiQualityMetrics: FeedbackFeedbackService,
  createFindingFeedback: FeedbackFeedbackService,
  createRunFeedback: FeedbackFeedbackService,
  listFindingFeedback: FeedbackFeedbackService,
  listRunFeedback: FeedbackFeedbackService,
  remove: FeedbackFeedbackService,
  updateMine: FeedbackFeedbackService,
} as const;

// -------------------- issues --------------------










export const issuesHandlers = {
  createReport: IssuesService,
  downloadAttachment: IssuesService,
  getForAdmin: IssuesService,
  getMine: IssuesService,
  listForAdmin: IssuesService,
  listMine: IssuesService,
  updateMyReport: IssuesService,
  updateStatus: IssuesService,
  uploadAttachment: IssuesService,
} as const;

// -------------------- notifications --------------------


export const notificationsHandlers = {
  countUnread: NotificationsNotificationsService,
  dispatch: NotificationsNotificationsService,
  getDetail: NotificationsNotificationsService,
  listForUser: NotificationsNotificationsService,
  markAsRead: NotificationsNotificationsService,
  updatePreferences: NotificationsNotificationsService,
} as const;

// -------------------- overview --------------------


export const overviewHandlers = {
  getUserOverview: OverviewOverviewService,
  getWorkspaceOverview: OverviewOverviewService,
} as const;

// -------------------- projects --------------------
















export const projectsHandlers = {
  addProjectMember: ProjectsService,
  createProject: ProjectsService,
  deleteProject: ProjectsService,
  getProjectById: ProjectsService,
  getProjectsByWorkspace: ProjectsService,
  getWorkspaceName: ProjectsService,
  listMembers: ProjectsService,
  listProjectsByWorkspace: ProjectsService,
  markCompleted: ProjectsService,
  removeProjectMember: ProjectsService,
  resolveUserProjectRole: ProjectsService,
  setHasDataset: ProjectsService,
  transferProjectOwner: ProjectsService,
  updateProject: ProjectsService,
  updateProjectMemberRole: ProjectsService,
} as const;

// -------------------- users --------------------
















export const usersHandlers = {
  createSession: UsersService,
  createUser: UsersService,
  findActiveSessions: UsersService,
  findByEmail: UsersService,
  findById: UsersService,
  findPaged: UsersService,
  findSessionById: UsersService,
  findSessionByTokenHash: UsersService,
  revokeAllUserSessions: UsersService,
  revokeSession: UsersService,
  revokeSessionById: UsersService,
  softDeleteUser: UsersService,
  touchSession: UsersService,
  updateNotificationPreferences: UsersService,
  updateProfile: UsersService,
} as const;

// -------------------- workspaces --------------------















export const workspacesHandlers = {
  addMember: WorkspacesService,
  checkWorkspaceUploadQuota: WorkspacesService,
  createWorkspace: WorkspacesService,
  deleteWorkspace: WorkspacesService,
  getWorkspaceById: WorkspacesService,
  getWorkspaces: WorkspacesService,
  incrementStorageUsed: WorkspacesService,
  leaveWorkspace: WorkspacesService,
  listMembers: WorkspacesService,
  listWorkspaces: WorkspacesService,
  removeMember: WorkspacesService,
  resolveUserWorkspaceRole: WorkspacesService,
  transferOwner: WorkspacesService,
  updateWorkspace: WorkspacesService,
} as const;
