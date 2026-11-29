# Đối chiếu toàn bộ command/query handler hiện có

> **2026-11-29 (ADR-0003):** handler đã gộp thành method của service; tệp `*.handler.ts` không còn. Mỗi dòng giữ tên handler cũ và ghi method tương ứng sau dấu `→`; dòng không có `→` là chưa tìm được method cùng tên.

Ngày lập: 2026-11-16. **Cập nhật: 2026-11-21** — danh sách regenerate từ cây nguồn thực tế (`src/modules/*/application/{commands,queries}/*.handler.ts`).

**Tổng: 107 handler** — 61 command + 46 query. Có mặt trong danh sách không có nghĩa đã được test hoặc đã đọc/kiểm chứng mọi nhánh.

Với **từng handler** dưới đây, triển khai tối thiểu các nhánh phù hợp: đầu vào hợp lệ; đầu vào biên/không hợp lệ; tài nguyên thiếu/đã xóa; dependency trả null/throw; kiểm tra kết quả và phạm vi side effect; đối với mutation kiểm tra không ghi khi bị từ chối và xử lý cập nhật thất bại. Handler forwarding thuần chỉ cần contract mapping, không lặp lại toàn bộ test của dependency. Quyền ở guard/controller phải test tại SEC, không bắt handler phải có kiểm tra chưa được phân công.

## analysis

Checklist: [09_analysis_workflows_reports.md](09_analysis_workflows_reports.md).

- [ ] `modules/analysis/application/commands/build-prompt-for-job.handler.ts` → `AnalysisService.buildPromptForJob` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/commands/create-summary.handler.ts` → `AnalysisReportService.createSummary` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/commands/ingest-ai-result.handler.ts` → `AnalysisService.ingestAiResult` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/commands/request-report.handler.ts` → `AnalysisReportService.requestReport` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/commands/retry-job.handler.ts` → `AnalysisService.retryJob` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/commands/run-analysis.handler.ts` → `AnalysisService.runAnalysis` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/queries/download-report-file.handler.ts` → `AnalysisReportService.downloadReportFile` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/queries/get-job.handler.ts` → `AnalysisService.getJob` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/queries/get-report-file-meta.handler.ts` → `AnalysisReportService.getReportFileMeta` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/queries/get-result.handler.ts` → `AnalysisService.getResult` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/analysis/application/queries/get-summary.handler.ts` → `AnalysisReportService.getSummary` — áp dụng checklist module và các nhánh chung ở trên.

> Ngoài handler còn có `run-analysis.handler.ts` sinh kết quả DQ và `build-prompt-for-job.handler.ts` sinh prompt AI — kiểm tra chéo với checklist 08 (thuật toán) và 10 (AI).

## audit

Checklist: [14_realtime_audit_overview.md](14_realtime_audit_overview.md).

- [ ] `modules/audit/application/commands/log.handler.ts` → `AuditService.log` — áp dụng checklist module và các nhánh chung ở trên.

> Module audit dùng facade `AUDIT_LOGGER_PORT`; handler chỉ ghi log kiểm toán, không trả lỗi nghiệp vụ cho người dùng.

## auth

Checklist: [01_auth.md](01_auth.md).

- [ ] `modules/auth/application/commands/change-password.handler.ts` → `AuthService.changePassword` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/forgot-password.handler.ts` → `AuthService.forgotPassword` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/login-with-google.handler.ts` → `AuthService.loginWithGoogle` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/login.handler.ts` → `AuthService.login` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/logout.handler.ts` → `AuthService.logout` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/refresh-access-token.handler.ts` → `AuthService.refreshAccessToken` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/register.handler.ts` → `AuthService.register` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/reset-password.handler.ts` → `AuthService.resetPassword` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/commands/revoke-session.handler.ts` → `AuthService.revokeSession` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/queries/get-session-by-id.handler.ts` → `AuthService.getSessionById` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/auth/application/queries/get-sessions.handler.ts` → `AuthService.getSessions` — áp dụng checklist module và các nhánh chung ở trên.

> Auth có 2 nhóm: token/session (login, refresh, logout, revoke) và Google OAuth 2.0 (PKCE + CSRF state). Kiểm tra cả 2 chiều token.

## data-view

Checklist: [07_data_view.md](07_data_view.md).

- [ ] `modules/data-view/application/queries/get-chart-data.handler.ts` → `DataViewService.getChartData` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/data-view/application/queries/get-column-stats.handler.ts` → `DataViewService.getColumnStats` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/data-view/application/queries/get-records.handler.ts` → `DataViewService.getRecords` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/data-view/application/queries/query-records.handler.ts` → `DataViewService.queryRecords` — áp dụng checklist module và các nhánh chung ở trên.

> Các handler đọc dữ liệu với keyset cursor; kiểm tra `hasMore`/`nextCursor` và 14 toán tử lọc.

## datasets

Checklist: [06_datasets_import_columns.md](06_datasets_import_columns.md).

- [ ] `modules/datasets/application/commands/cascade-project-datasets.handler.ts` → `DatasetsService.cascadeProjectDatasets` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/datasets/application/commands/delete-dataset.handler.ts` → `DatasetsService.deleteDataset` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/datasets/application/commands/ingest-dataset-stream.handler.ts` → `DatasetsService.ingestDatasetStream` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/datasets/application/commands/map-props-to-original-names.handler.ts` → `DatasetsService.mapPropsToOriginalNames` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/datasets/application/queries/download-dataset-file.handler.ts` → `DatasetsService.downloadDatasetFile` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/datasets/application/queries/get-dataset-by-id.handler.ts` → `DatasetsService.getDatasetById` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/datasets/application/queries/get-dataset-by-project-id.handler.ts` → `DatasetsService.getDatasetByProjectId` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/datasets/application/queries/get-dataset-schema.handler.ts` → `DatasetsService.getDatasetSchema` — áp dụng checklist module và các nhánh chung ở trên.

> Ingestion là streaming (busboy); reset/rename column là command ghi. Kiểm tra tính bất biến key `c0..cN`.

## feedback

Checklist: [13_feedback.md](13_feedback.md).

- [ ] `modules/feedback/application/commands/ai-quality-metrics.handler.ts` → `FeedbackService.aiQualityMetrics` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/feedback/application/commands/create-finding-feedback.handler.ts` → `FeedbackService.createFindingFeedback` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/feedback/application/commands/create-run-feedback.handler.ts` → `FeedbackService.createRunFeedback` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/feedback/application/commands/remove.handler.ts` → `FeedbackService.remove` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/feedback/application/commands/update-mine.handler.ts` → `FeedbackService.updateMine` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/feedback/application/queries/list-finding-feedback.handler.ts` → `FeedbackService.listFindingFeedback` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/feedback/application/queries/list-run-feedback.handler.ts` → `FeedbackService.listRunFeedback` — áp dụng checklist module và các nhánh chung ở trên.

> Hai tầng feedback: theo finding và theo run. Kiểm tra `trust_score` và nhãn bắt buộc có lý do.

## issues

Checklist: [11_issues.md](11_issues.md).

- [ ] `modules/issues/application/commands/create-report.handler.ts` → `IssuesService.createReport` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/commands/update-my-report.handler.ts` → `IssuesService.updateMyReport` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/commands/update-status.handler.ts` → `IssuesService.updateStatus` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/commands/upload-attachment.handler.ts` → `IssuesService.uploadAttachment` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/queries/download-attachment.handler.ts` → `IssuesService.downloadAttachment` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/queries/get-for-admin.handler.ts` → `IssuesService.getForAdmin` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/queries/get-mine.handler.ts` → `IssuesService.getMine` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/queries/list-for-admin.handler.ts` → `IssuesService.listForAdmin` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/issues/application/queries/list-mine.handler.ts` → `IssuesService.listMine` — áp dụng checklist module và các nhánh chung ở trên.

> Vòng đời issue có 5 trạng thái; kiểm tra bảng chuyển trạng thái hợp lệ và quyền sửa theo vai trò.

## notifications

Checklist: [12_notifications.md](12_notifications.md).

- [ ] `modules/notifications/application/commands/dispatch.handler.ts` → `NotificationsService.dispatch` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/notifications/application/commands/mark-as-read.handler.ts` → `NotificationsService.markAsRead` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/notifications/application/commands/update-preferences.handler.ts` → `NotificationsService.updatePreferences` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/notifications/application/queries/count-unread.handler.ts` → `NotificationsService.countUnread` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/notifications/application/queries/get-detail.handler.ts` → `NotificationsService.getDetail` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/notifications/application/queries/list-for-user.handler.ts` → `NotificationsService.listForUser` — áp dụng checklist module và các nhánh chung ở trên.

> 10 loại thông báo; `issue_needs_info` và `security_alert` bắt buộc gửi. Kiểm tra thứ tự ghi DB trước rồi dispatch.

## overview

Checklist: [14_realtime_audit_overview.md](14_realtime_audit_overview.md).

- [ ] `modules/overview/application/queries/get-user-overview.handler.ts` → `OverviewService.getUserOverview` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/overview/application/queries/get-workspace-overview.handler.ts` → `OverviewService.getWorkspaceOverview` — áp dụng checklist module và các nhánh chung ở trên.

> Handler chỉ đọc và tổng hợp số liệu, không ghi. Kiểm tra pipeline `$facet` trả đúng cấu trúc.

## projects

Checklist: [05_projects.md](05_projects.md).

- [ ] `modules/projects/application/commands/add-project-member.handler.ts` → `ProjectsService.addProjectMember` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/cascade-workspace-projects.handler.ts` → `ProjectsService.cascadeWorkspaceProjects` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/create-project.handler.ts` → `ProjectsService.createProject` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/delete-project.handler.ts` → `ProjectsService.deleteProject` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/mark-completed.handler.ts` → `ProjectsService.markCompleted` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/remove-project-member.handler.ts` → `ProjectsService.removeProjectMember` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/set-has-dataset.handler.ts` → `ProjectsService.setHasDataset` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/transfer-project-owner.handler.ts` → `ProjectsService.transferProjectOwner` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/update-project-member-role.handler.ts` → `ProjectsService.updateProjectMemberRole` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/commands/update-project.handler.ts` → `ProjectsService.updateProject` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/queries/get-project-by-id.handler.ts` → `ProjectsService.getProjectById` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/queries/get-projects-by-workspace.handler.ts` → `ProjectsService.getProjectsByWorkspace` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/queries/get-workspace-name.handler.ts` → `ProjectsService.getWorkspaceName` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/queries/list-all-projects.handler.ts` → `ProjectsService.listAllProjects` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/queries/list-members.handler.ts` → `ProjectsService.listMembers` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/queries/list-projects-by-workspace.handler.ts` → `ProjectsService.listProjectsByWorkspace` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/projects/application/queries/resolve-user-project-role.handler.ts` → `ProjectsService.resolveUserProjectRole` — áp dụng checklist module và các nhánh chung ở trên.

> 3 vai trò project (owner/member/viewer); có optimistic locking qua `expectedVersion`.

## realtime

Checklist: [14_realtime_audit_overview.md](14_realtime_audit_overview.md).

Không có command/query handler trong snapshot này; dùng service/gateway ở checklist tương ứng.

> Không có command/query handler — kiểm tra gateway, transport port và cách thu hồi socket.

## users

Checklist: [02_users.md](02_users.md).

- [ ] `modules/users/application/commands/block-user.handler.ts` → `UsersService.blockUser` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/create-session.handler.ts` → `UsersService.createSession` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/create-user.handler.ts` → `UsersService.createUser` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/revoke-all-user-sessions.handler.ts` → `UsersService.revokeAllUserSessions` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/revoke-session-by-id.handler.ts` → `UsersService.revokeSessionById` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/revoke-session.handler.ts` → `UsersService.revokeSession` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/soft-delete-user.handler.ts` → `UsersService.softDeleteUser` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/touch-session.handler.ts` → `UsersService.touchSession` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/unblock-user.handler.ts` → `UsersService.unblockUser` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/update-notification-preferences.handler.ts` → `UsersService.updateNotificationPreferences` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/commands/update-profile.handler.ts` → `UsersService.updateProfile` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/queries/find-active-sessions.handler.ts` → `UsersService.findActiveSessions` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/queries/find-by-email.handler.ts` → `UsersService.findByEmail` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/queries/find-by-id.handler.ts` → `UsersService.findById` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/queries/find-paged.handler.ts` → `UsersService.findPaged` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/queries/find-session-by-id.handler.ts` → `UsersService.findSessionById` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/users/application/queries/find-session-by-token-hash.handler.ts` → `UsersService.findSessionByTokenHash` — áp dụng checklist module và các nhánh chung ở trên.

> Tách hồ sơ (`User`) và phiên (`UserSession`). Kiểm tra thu hồi phiên khi user bị block/xoá.

## workspaces

Checklist: [04_workspaces.md](04_workspaces.md).

- [ ] `modules/workspaces/application/commands/add-member.handler.ts` → `WorkspacesService.addMember` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/commands/create-workspace.handler.ts` → `WorkspacesService.createWorkspace` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/commands/delete-workspace.handler.ts` → `WorkspacesService.deleteWorkspace` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/commands/increment-storage-used.handler.ts` → `WorkspacesService.incrementStorageUsed` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/commands/leave-workspace.handler.ts` → `WorkspacesService.leaveWorkspace` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/commands/remove-member.handler.ts` → `WorkspacesService.removeMember` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/commands/transfer-owner.handler.ts` → `WorkspacesService.transferOwner` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/commands/update-workspace.handler.ts` → `WorkspacesService.updateWorkspace` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/queries/check-workspace-upload-quota.handler.ts` → `WorkspacesService.checkWorkspaceUploadQuota` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/queries/get-workspace-by-id.handler.ts` → `WorkspacesService.getWorkspaceById` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/queries/get-workspaces.handler.ts` → `WorkspacesService.getWorkspaces` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/queries/list-members.handler.ts` → `WorkspacesService.listMembers` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/queries/list-workspaces.handler.ts` → `WorkspacesService.listWorkspaces` — áp dụng checklist module và các nhánh chung ở trên.
- [ ] `modules/workspaces/application/queries/resolve-user-workspace-role.handler.ts` → `WorkspacesService.resolveUserWorkspaceRole` — áp dụng checklist module và các nhánh chung ở trên.

> Quota 20 workspace/user; có bàn giao owner và rời workspace. Kiểm tra giới hạn lưu trữ.

## Nhóm khác ngoài handler

Domain/value objects/utils: STAT, AI, VIEW, SHR và checklist module. Repository/mapper: kiểm tra mapping/query builder với model giả, kết nối thật tại INT. DTO/controller/guard/filter/interceptor: HTTP, SEC. Worker/event/storage/realtime: RUN, AI, SHR, RTO. Module wiring/bootstrap: integration, không tính là unit thuần.
