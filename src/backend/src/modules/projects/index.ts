/**
 * Public contract của module PROJECTS.
 *
 * Các module khác chỉ được import qua file này (quy tắc CA8 — cross-module
 * import phải đi qua public contract), không import sâu vào file nội bộ của module.
 *
 * Gồm 2 nhóm:
 *  1. Repository port (dành cho module đọc dữ liệu thô, ví dụ `overview`).
 *  2. Facade port `PROJECT_ACCESS_PORT` (dành cho module cần thao tác nghiệp vụ
 *     trên project mà không cần biết cấu trúc lưu trữ — L3a/R2).
 */
export {
  PROJECT_REPOSITORY_PORT,
  PROJECT_SORT_OPTIONS,
  PROJECT_MEMBER_SORT_OPTIONS,
  type ProjectListQuery,
  type ProjectListInput,
  type ProjectMembersListInput,
  type ProjectMemberSort,
  type ProjectMemberRole,
  type ProjectMemberRecord,
  type ProjectMemberView,
  type ProjectStatus,
  type ProjectRepositoryPort,
  type CreateProjectRecord,
  Project,
  type ProjectProps,
  type ProjectMember,
  PROJECT_ACCESS_PORT,
  type ProjectAccessRole,
  type ProjectAccessPort,
  PROJECT_MEMBER_ROLES,
  canAccessProject,
  canModerateProject,
} from './projects.types';
export { ProjectPolicyLoader } from './project-policy.loader';
export { ProjectScopePolicyLoader } from './project-scope-policy.loader';
export { WorkspaceScopePolicyLoader } from './workspace-scope-policy.loader';
export { ProjectsService } from './projects.service';
