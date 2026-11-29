/**
 * Public contract của module WORKSPACES.
 *
 * Các module khác chỉ được import qua file này (quy tắc CA8 — cross-module
 * import phải đi qua public contract), không import sâu vào file nội bộ của module.
 *
 * Gồm 2 nhóm:
 *  1. Repository port (dành cho module đọc dữ liệu thô, ví dụ `overview`).
 *  2. Facade port `WORKSPACE_ACCESS_PORT` (thao tác nghiệp vụ trên workspace
 *     mà không cần biết cấu trúc lưu trữ — L3a/R2).
 */
export {
  WORKSPACE_REPOSITORY_PORT,
  WORKSPACE_SORT_OPTIONS,
  WORKSPACE_MEMBER_SORT_OPTIONS,
  type WorkspaceListQuery,
  type WorkspaceListInput,
  type WorkspaceMembersListInput,
  type WorkspaceMemberSort,
  type WorkspaceMemberRecord,
  type WorkspaceMemberView,
  type WorkspaceRepositoryPort,
  type CreateWorkspaceRecord,
  Workspace,
  type WorkspaceProps,
  type WorkspaceMember,
  WORKSPACE_ACCESS_PORT,
  type WorkspaceAccessRole,
  type WorkspaceAccessPort,
  WORKSPACE_ROLES,
  isWorkspaceMember,
  isWorkspaceOwner,
  resolveWorkspaceRole,
  type WorkspaceRole,
} from './workspaces.types';
export { WorkspacePolicyLoader } from './workspace-policy.loader';
export { WorkspacesService } from './workspaces.service';
