/** PROJECTS — Types, entity, port (Template Simple). */
import { PROJECT_OUTBOX_EVENTS } from '../../shared/domain/utils/outbox-events';
import { BaseEntity, type BaseEntityProps } from '../../shared/domain/entities';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/domain/errors';
import type { ListCursor } from '../../shared/domain/utils/list-cursor';

/**
 * Value object — vai trò & quyền trong project.
 *
 * **Nguồn sự thật cho quyền project:**
 *   - Ma trận quyền Phần 6 v7 §3.5.
 *   - Đặc tả Phần 2 v11: `WS-07` (thành viên workspace mặc định là
 *     `PROJ-VIEWER` trong mọi project của workspace), `PROJ-03`
 *     (xem project — "có quyền xem"), `PROJ-04`/`PROJ-05`/`PROJ-10`/`PROJ-11`.
 *   - CASL ability factory (`casl-ability.factory.ts`) mục 3c/4c: `WS-MEMBER`
 *     và `PROJ-VIEWER` đều được `Action.Read` trên `Project`.
 *
 * **Vì sao VO này quan trọng:** ma trận quyền được viết lại ở nhiều nơi
 * (guard CASL, handler, query). VO là bản "trung tâm" để entity tự bảo vệ —
 * handler gọi `project.assertCanModerate()` / `project.assertCanAccess()`,
 * không tự viết lại điều kiện.
 */

/** Vai trò thành viên project. */
export const PROJECT_MEMBER_ROLES = ['owner', 'member', 'viewer'] as const;

export type ProjectMemberRole = (typeof PROJECT_MEMBER_ROLES)[number];

/**
 * Quyền **điều hành** project (đổi vai trò thành viên, nhượng quyền Owner,
 * cập nhật thông tin project — PROJ-04/PROJ-10/PROJ-11).
 *
 * Chỉ `PROJ-OWNER` và `WS-OWNER` (Workspace Owner có toàn quyền quản trị với
 * mọi project trong workspace — WS-09).
 *
 * `PROJ-MEMBER` và `PROJ-VIEWER` **không** được điều hành.
 */
export function canModerateProject(
  projectRole: string | null,
  workspaceRole: string | null,
): boolean {
  return projectRole === 'owner' || workspaceRole === 'owner';
}

/**
 * Quyền **đọc** nội dung project (PROJ-03 — "có quyền xem").
 *
 * Được đọc khi:
 *   - `PROJ-OWNER` / `PROJ-MEMBER` / `PROJ-VIEWER` — thành viên project.
 *   - `WS-OWNER` — toàn quyền với mọi project trong workspace.
 *   - `WS-MEMBER` — theo đặc tả `WS-07`, thành viên workspace **mặc định là
 *     `PROJ-VIEWER`** trong mọi project của workspace, nên có quyền đọc.
 *     Khớp với CASL mục 3c (`can(Action.Read, 'Project', { workspace_id: ... })`).
 *
 * Không có quan hệ nào → `false` (entity ném `ForbiddenError`).
 */
export function canAccessProject(
  projectRole: string | null,
  workspaceRole: string | null,
): boolean {
  if (workspaceRole === 'owner' || workspaceRole === 'member') return true;
  return (
    projectRole === 'owner' || projectRole === 'member' || projectRole === 'viewer'
  );
}

export const PROJECT_STATUSES = ['not_started', 'in_progress', 'completed'] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export function isProjectCompleted(status: string): boolean {
  return status === 'completed';
}

export const PROJECT_EVENTS = {
  CREATED: 'project.created',
  DELETED: 'project.deleted',
  MEMBER_ADDED: 'project.member_added',
  /** Project bị xóa mềm → trigger cascade xóa dataset (và file R2) bên trong. */
  DELETED_CASCADE: PROJECT_OUTBOX_EVENTS.DELETED,
} as const;

export type ProjectEventName = (typeof PROJECT_EVENTS)[keyof typeof PROJECT_EVENTS];

/**
 * PROJECT — Aggregate root.
 *
 * **Vì sao cần entity thay vì `ProjectRecord` (interface trần)?**
 * Trước Bước 3, các invariant của project nằm rải rác trong handler:
 *   - `remove-project-member.handler.ts`: không xoá được Project Owner.
 *   - `update-project-member-role.handler.ts`: không đổi vai trò Owner tại đây.
 *   - `transfer-project-owner.handler.ts`: chỉ Owner được nhượng, mục tiêu phải là thành viên.
 *   - `mark-completed.handler.ts`: chỉ `in_progress` mới lưu hoàn tất.
 *   - `set-has-dataset.handler.ts`: `status` suy ra từ `hasDataset`.
 *
 * Entity gom hết vào **một chỗ**, tự bảo vệ (Phần 5 §3.3).
 *
 * **Quy tắc bất di bất dịch:**
 *   1. State riêng tư + getter công khai — không có setter tự do.
 *   2. `static create()` (tạo mới) và `static reconstitute()` (dựng lại từ DB).
 *   3. Invariant kiểm tra trong entity, ném `DomainError` — **không** ném
 *      `HttpException` (Bước 2) và **không** ném `Error` trần.
 */

/** Thành viên project — thuộc về aggregate. */
export interface ProjectMember {
  userId: string;
  role: ProjectMemberRole;
  joinedAt: Date;
}

/** Props đầy đủ của aggregate project. */
export interface ProjectProps extends BaseEntityProps {
  workspaceId: string;
  name: string;
  description: string;
  hasDataset: boolean;
  status: ProjectStatus;
  members: ProjectMember[];
  lastAccessedAt: Date | null;
  createdBy: string;
}

/**
 * Aggregate root `Project`.
 *
 * Đặc tính:
 *   - **Đúng 1 Owner** — luôn có đúng một thành viên role `owner`.
 *   - **`status` suy ra từ `hasDataset`** — `not_started` ↔ `in_progress`,
 *     `completed` là trạng thái chốt (PROJ-12).
 *   - **Phát domain event** — `project.created`, `project.member_added`.
 */
export class Project extends BaseEntity<ProjectProps> {
  private constructor(props: ProjectProps) {
    super(props);
  }

  // ── Getters ──────────────────────────────────────────────────────────────

  get workspaceId(): string {
    return this.props.workspaceId;
  }

  get name(): string {
    return this.props.name;
  }

  get description(): string {
    return this.props.description;
  }

  get hasDataset(): boolean {
    return this.props.hasDataset;
  }

  get status(): ProjectStatus {
    return this.props.status;
  }

  get members(): ReadonlyArray<ProjectMember> {
    return this.props.members;
  }

  get lastAccessedAt(): Date | null {
    return this.props.lastAccessedAt;
  }

  get createdBy(): string {
    return this.props.createdBy;
  }

  // ── Factory ──────────────────────────────────────────────────────────────

  /**
   * Tạo project mới — `ownerId` là Project Owner (mặc định = người tạo).
   *
   * Phát domain event `project.created`.
   */
  static create(props: {
    id: string;
    workspaceId: string;
    name: string;
    description?: string;
    createdBy: string;
    ownerId?: string;
    now?: Date;
  }): Project {
    const now = props.now ?? new Date();
    const ownerId = props.ownerId ?? props.createdBy;
    const project = new Project({
      id: props.id,
      workspaceId: props.workspaceId,
      name: props.name,
      description: props.description ?? '',
      hasDataset: false,
      status: 'not_started',
      members: [{ userId: ownerId, role: 'owner', joinedAt: now }],
      lastAccessedAt: now,
      createdBy: props.createdBy,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      version: 1,
    });
    project.addDomainEvent({
      eventType: PROJECT_EVENTS.CREATED,
      aggregateId: props.id,
      payload: { name: props.name, workspaceId: props.workspaceId, ownerId },
      occurredAt: now,
    });
    return project;
  }

  /**
   * Dựng lại project từ dữ liệu đã lưu — **không** phát event.
   */
  static reconstitute(props: ProjectProps): Project {
    return new Project({
      ...props,
      members: props.members.map((m) => ({ ...m })),
    });
  }

  // ── Truy vấn ─────────────────────────────────────────────────────────────

  /** Thành viên có role `owner` — luôn tồn tại (invariant). */
  get owner(): ProjectMember | undefined {
    return this.props.members.find((m) => m.role === 'owner');
  }

  /** Vai trò của user trong project — `null` nếu không phải thành viên. */
  roleOf(userId: string): ProjectMemberRole | null {
    return this.props.members.find((m) => m.userId === userId)?.role ?? null;
  }

  isMember(userId: string): boolean {
    return this.props.members.some((m) => m.userId === userId);
  }

  // ── Hành vi ──────────────────────────────────────────────────────────────

  /**
   * Đổi tên / mô tả project.
   *
   * Invariant: tên rỗng hoặc quá dài → `ValidationError`.
   */
  rename(name?: string, description?: string): void {
    if (name !== undefined) {
      const trimmed = name.trim();
      if (trimmed.length === 0) {
        throw new ValidationError('Tên dự án không được để trống');
      }
      if (trimmed.length > 100) {
        throw new ValidationError('Tên dự án không được vượt quá 100 ký tự');
      }
      this.props.name = trimmed;
    }
    if (description !== undefined) {
      if (description.length > 500) {
        throw new ValidationError('Mô tả dự án không được vượt quá 500 ký tự');
      }
      this.props.description = description;
    }
    this.props.updatedAt = new Date();
  }

  /**
   * Đánh dấu project có/không có dataset — `status` tự suy ra theo quy tắc
   * "dữ liệu bất biến" (Phần 2 v11 §3.36.1).
   *
   * Quy tắc suy ra trạng thái:
   *   - Có dataset + chưa `completed` → `in_progress`.
   *   - Không có dataset → `not_started` (kể cả từ `completed` — đặc tả §3.36.1
   *     quy tắc 2: "Xoá dataset → trở về `not_started`").
   *   - Giữ nguyên `completed` khi vẫn còn dataset (kết quả phân tích đã lưu
   *     vẫn còn hiệu lực).
   */
  setHasDataset(hasDataset: boolean): void {
    this.props.hasDataset = hasDataset;
    if (hasDataset) {
      if (this.props.status === 'not_started') this.props.status = 'in_progress';
    } else if (this.props.status !== 'not_started') {
      this.props.status = 'not_started';
    }
    this.props.updatedAt = new Date();
  }

  /**
   * Đặt trạng thái `completed` (PROJ-12).
   *
   * Invariant: chỉ project `in_progress` mới được hoàn tất → `ValidationError`.
   */
  markCompleted(): void {
    if (this.props.status !== 'in_progress') {
      throw new ValidationError(
        'Chỉ project in_progress mới được lưu hoàn tất (completed)',
      );
    }
    this.props.status = 'completed';
    this.props.updatedAt = new Date();
  }

  /**
   * Thêm thành viên.
   *
   * Invariant:
   *   - Đã là thành viên → `ConflictError`.
   *   - Thêm Owner mới → phải qua `transferOwnershipTo()`.
   *
   * Phát domain event `project.member_added`.
   */
  addMember(userId: string, role: Exclude<ProjectMemberRole, 'owner'> = 'viewer'): void {
    if (this.isMember(userId)) {
      throw new ConflictError('Người dùng đã là thành viên project');
    }
    const now = new Date();
    this.props.members.push({ userId, role, joinedAt: now });
    this.props.updatedAt = now;
    this.addDomainEvent({
      eventType: PROJECT_EVENTS.MEMBER_ADDED,
      aggregateId: this.props.id,
      payload: { userId, role },
      occurredAt: now,
    });
  }

  /**
   * Xoá thành viên.
   *
   * Invariant:
   *   - Không xoá được Project Owner → `ValidationError`.
   *   - User không phải thành viên → `NotFoundError`.
   */
  removeMember(userId: string): void {
    const member = this.props.members.find((m) => m.userId === userId);
    if (!member) throw new NotFoundError('Người dùng không thuộc project này');
    if (member.role === 'owner') {
      throw new ValidationError(
        'Không thể xóa Project Owner — hãy nhượng quyền trước (PROJ-11)',
      );
    }
    this.props.members = this.props.members.filter((m) => m.userId !== userId);
    this.props.updatedAt = new Date();
  }

  /**
   * Đổi vai trò thành viên.
   *
   * Invariant: không đổi vai trò Owner tại đây → `ValidationError`.
   */
  changeMemberRole(userId: string, role: Exclude<ProjectMemberRole, 'owner'>): void {
    const member = this.props.members.find((m) => m.userId === userId);
    if (!member) throw new NotFoundError('Người dùng không thuộc project này');
    if (member.role === 'owner') {
      throw new ValidationError(
        'Không đổi vai trò Owner tại đây — dùng nhượng quyền (PROJ-11)',
      );
    }
    this.props.members = this.props.members.map((m) =>
      m.userId === userId ? { ...m, role } : m,
    );
    this.props.updatedAt = new Date();
  }

  /**
   * Nhượng quyền Project Owner.
   *
   * Invariant:
   *   - Chỉ Owner hiện tại được nhượng → `ForbiddenError`.
   *   - Không nhượng cho chính mình → `ValidationError`.
   *   - Mục tiêu phải là thành viên → `ValidationError`.
   */
  transferOwnershipTo(actorUserId: string, targetUserId: string): void {
    const owner = this.owner;
    if (!owner || owner.userId !== actorUserId) {
      throw new ForbiddenError('Chỉ Project Owner mới được nhượng quyền');
    }
    if (actorUserId === targetUserId) {
      throw new ValidationError('Không thể nhượng cho chính mình');
    }
    if (!this.isMember(targetUserId)) {
      throw new ValidationError('Chỉ nhượng cho thành viên project');
    }

    const now = new Date();
    this.props.members = this.props.members.map((m) => {
      if (m.userId === actorUserId) return { ...m, role: 'member' as ProjectMemberRole };
      if (m.userId === targetUserId) return { ...m, role: 'owner' as ProjectMemberRole };
      return { ...m };
    });
    this.props.updatedAt = now;
  }

  /**
   * Kiểm tra quyền điều hành project (đổi vai trò, xoá, nhượng quyền…).
   *
   * `workspaceRole` cho phép Workspace Owner điều hành mọi project trong workspace.
   */
  assertCanModerate(projectRole: string | null, workspaceRole: string | null): void {
    if (!canModerateProject(projectRole, workspaceRole)) {
      throw new ForbiddenError('Không có quyền điều hành project');
    }
  }

  /** Kiểm tra quyền truy cập project (đọc). */
  assertCanAccess(projectRole: string | null, workspaceRole: string | null): void {
    if (!canAccessProject(projectRole, workspaceRole)) {
      throw new ForbiddenError('Không có quyền truy cập project');
    }
  }

  /** Đánh dấu đã truy cập (dùng cho sắp xếp `last_accessed`). */
  touchLastAccessed(at: Date = new Date()): void {
    this.props.lastAccessedAt = at;
  }

  /** Bản chụp props — dùng cho mapper chuyển entity → persistence. */
  toProps(): ProjectProps {
    return {
      id: this.props.id,
      workspaceId: this.props.workspaceId,
      name: this.props.name,
      description: this.props.description,
      hasDataset: this.props.hasDataset,
      status: this.props.status,
      members: this.props.members.map((m) => ({ ...m })),
      lastAccessedAt: this.props.lastAccessedAt,
      createdBy: this.props.createdBy,
      createdAt: this.props.createdAt,
      updatedAt: this.props.updatedAt,
      deletedAt: this.props.deletedAt ?? null,
      version: this.props.version,
    };
  }
}

/**
 * PROJECTS — Facade port (driving port) cho module khác.
 *
 * Vì sao cần (L3a — quy tắc R2):
 * Module khác KHÔNG được import trực tiếp `ProjectsService` (application của
 * module khác) — đó là phụ thuộc trực tiếp giữa các bounded context, khiến
 * module không thể thay thế/test độc lập.
 *
 * Thay vào đó, module `projects` **sở hữu** hợp đồng này, export qua
 * `modules/projects/index.ts` (public contract — L4/R6), và bind token tới
 * `ProjectsService` trong `ProjectsModule`.
 *
 * Chỉ những thao tác thực sự cần từ bên ngoài mới được mở ở đây — không
 * expose cả repository, không expose CRUD nội bộ.
 */

export const PROJECT_ACCESS_PORT = Symbol('ProjectAccessPort');

export type ProjectAccessRole = 'owner' | 'member' | 'viewer';

export interface ProjectAccessPort {
  /** Đọc một project theo id (không tự động "touch" last-accessed). */
  getProjectById(id: string): Promise<Project>;
  /**
   * Vai trò của user trong project.
   * @param workspaceRole vai trò user trong workspace chứa project (nếu biết) — dùng
   *                     để suy luận `viewer` khi user chỉ là thành viên workspace.
   */
  resolveUserProjectRole(
    projectId: string,
    userId: string,
    workspaceRole?: 'owner' | 'member' | null,
  ): Promise<ProjectAccessRole | null>;
  /** Cập nhật cờ "project đã có dataset" (datasets module gọi khi ingest/xóa). */
  setHasDataset(projectId: string, hasDataset: boolean): Promise<boolean>;
}

/**
 * PROJECT — Domain repository port (hexagonal chuẩn).
 * Application chỉ gọi qua port này. Không mongoose, không NestJS.
 *
 * **Bước 3 — Rich Domain Model:** port trả **entity** `Project`, không trả
 * interface trần. Adapter map document → entity qua `Project.reconstitute()`.
 */

export const PROJECT_REPOSITORY_PORT = Symbol('ProjectRepositoryPort');

/** Các kiểu sắp xếp được hỗ trợ cho danh sách project. */
export const PROJECT_SORT_OPTIONS = [
  'last_accessed',
  'updated',
  'name_asc',
  'name_desc',
  'joined',
] as const;

export type ProjectSort = (typeof PROJECT_SORT_OPTIONS)[number];

/** Các kiểu sắp xếp được hỗ trợ cho danh sách thành viên project. */
export const PROJECT_MEMBER_SORT_OPTIONS = [
  'name_asc',
  'name_desc',
  'joined',
  'role',
] as const;

export type ProjectMemberSort = (typeof PROJECT_MEMBER_SORT_OPTIONS)[number];


export interface ProjectMemberRecord {
  userId: string;
  role: ProjectMemberRole;
  joinedAt: Date;
}

/**
 * Thành viên project kèm thông tin hồ sơ (đã populate tên/email — E6).
 * Được dùng cho endpoint PROJ-09 (danh sách + tìm kiếm thành viên).
 */
export interface ProjectMemberView extends ProjectMemberRecord {
  /** Khóa duy nhất của dòng (dùng làm tiebreaker cho keyset cursor). */
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
}

export interface ProjectListQuery {
  search?: string;
  status?: ProjectStatus;
  sort?: ProjectSort;
  /** Con trỏ keyset đã giải mã — `undefined` khi lấy trang đầu tiên. */
  cursor?: ListCursor;
  limit?: number;
}

/**
 * Input của use-case list project (tầng application → HTTP).
 * `cursor` ở đây là chuỗi opaque do client gửi lên, chưa giải mã.
 */
export interface ProjectListInput {
  search?: string;
  status?: ProjectStatus;
  sort?: ProjectSort;
  cursor?: string;
  limit?: number;
}

/**
 * Input của use-case PROJ-09 — danh sách thành viên project.
 * `cursor` ở đây là chuỗi opaque do client gửi lên, chưa giải mã.
 */
export interface ProjectMembersListInput {
  search?: string;
  role?: ProjectMemberRole;
  sort?: ProjectMemberSort;
  cursor?: string;
  limit?: number;
}

export interface CreateProjectRecord {
  workspaceId: string;
  name: string;
  description: string;
  createdBy: string;
  /** Project Owner được chỉ định (F1). Mặc định = `createdBy`. */
  ownerId?: string;
}

export interface AddProjectMemberRecord {
  userId: string;
  role: ProjectMemberRole;
}

export interface ProjectRepositoryPort {
  create(data: CreateProjectRecord): Promise<Project>;
  findById(id: string): Promise<Project | null>;
  findOneByWorkspaceAndName(workspaceId: string, name: string): Promise<Project | null>;
  findByWorkspace(workspaceId: string): Promise<Project[]>;
  /** E3/E4 — đếm project theo workspace (và theo trạng thái nếu có). */
  countByWorkspace(workspaceId: string, status?: ProjectStatus): Promise<number>;
  /** E3 — đếm project mà user là thành viên/owner. */
  countByUser(userId: string): Promise<number>;
  /**
   * Tất cả project user có quyền truy cập (là thành viên `project.members` hoặc
   * thuộc workspace user làm chủ) — dùng để resolve project context cho CASL.
   */
  findAllByUser(userId: string): Promise<Project[]>;
  findByWorkspacePaged(
    workspaceId: string,
    opts?: ProjectListQuery,
  ): Promise<{ items: Project[]; nextCursor: string | null; hasMore: boolean }>;
  /**
   * PROJ-02b — danh sách project **toàn hệ thống** (không giới hạn theo workspace),
   * phân trang keyset giống `findByWorkspacePaged`.
   *
   * Dùng cho màn hình "Danh sách dự án" của người dùng — gom project từ mọi
   * workspace mà họ có quyền. Quyền được lọc ở tầng application (CASL), không
   * lọc workspace trong query.
   */
  findAllPaged(
    userId: string,
    workspaceIds: string[],
    opts?: ProjectListQuery,
    /** `true` = quản trị viên hệ thống → xem toàn bộ project, không lọc quyền. */
    isAdmin?: boolean,
    /**
     * Id workspace **đã bị xóa** → project thuộc các workspace này bị loại khỏi
     * kết quả (lớp phòng thủ: cascade event có thể chưa được xử lý).
     */
    excludedWorkspaceIds?: string[],
  ): Promise<{ items: Project[]; nextCursor: string | null; hasMore: boolean }>;
  updateById(
    id: string,
    update: { name?: string; description?: string },
    expectedVersion?: number,
  ): Promise<Project | null>;
  softDelete(id: string): Promise<boolean>;
  /**
   * Cascade — soft-delete **toàn bộ** project thuộc workspace đã xóa.
   *
   * Gọi bởi consumer của event `WORKSPACE_DELETED` (module `projects` là chủ
   * sở hữu collection `projects`, nên chỉ nó mới được ghi vào đây).
   *
   * Trả về số project thực sự bị đánh dấu xóa (để log + kiểm thử).
   */
  softDeleteByWorkspace(workspaceId: string): Promise<number>;
  /**
   * Lấy danh sách id project **còn sống** thuộc workspace (dùng để cascade
   * xuống dataset — module `datasets` cần biết project nào còn dữ liệu).
   */
  findAliveIdsByWorkspace(workspaceId: string): Promise<string[]>;
  setHasDataset(projectId: string, hasDataset: boolean): Promise<boolean>;
  setStatus(projectId: string, status: ProjectStatus): Promise<boolean>;
  touchLastAccessed(projectId: string): Promise<void>;
  addMember(projectId: string, member: AddProjectMemberRecord): Promise<boolean>;
  removeMember(projectId: string, userId: string): Promise<boolean>;
  updateMemberRole(
    projectId: string,
    userId: string,
    role: ProjectMemberRole,
    expectedVersion?: number,
  ): Promise<boolean | null>;
  transferOwner(
    projectId: string,
    newOwnerId: string,
    expectedVersion?: number,
  ): Promise<boolean | null>;
  markCompleted(projectId: string, expectedVersion: number): Promise<boolean | null>;
}

/**
 * PROJECTS — Kiểu dữ liệu tầng application (input/output contract).
 *
 * Tách ra khỏi service gốc khi áp dụng §3.10 Command/Query pattern.
 * Không import HTTP, không import infrastructure.
 */

export const DEFAULT_LIMIT = 15;

export interface CreateProjectInput {
  name: string;
  description?: string;
  owner_id?: string;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
  expectedVersion?: number;
}

export interface AddProjectMemberInput {
  email: string;
  role?: 'member' | 'viewer';
}

export interface UpdateProjectMemberInput {
  role: 'member' | 'viewer';
  expectedVersion: number;
}

export interface TransferProjectOwnerInput {
  email: string;
  expectedVersion: number;
}
