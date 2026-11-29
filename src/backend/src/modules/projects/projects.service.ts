/** PROJECTS — Service (Template Simple). */
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PROJECT_REPOSITORY_PORT,
  type ProjectRepositoryPort,
  type Project,
  AddProjectMemberInput,
  CreateProjectInput,
  PROJECT_EVENTS,
  TransferProjectOwnerInput,
  UpdateProjectMemberInput,
  UpdateProjectInput,
  type ProjectListInput,
  DEFAULT_LIMIT,
  type ProjectMembersListInput,
  type ProjectMemberView,
} from './projects.types';
import { USER_REPOSITORY_PORT, type UserRepositoryPort } from '../users';
import { NotFoundError, ConflictError, ValidationError } from '../../shared/domain/errors';
import { WORKSPACE_OUTBOX_EVENTS } from '../../shared/domain/utils/outbox-events';
import { WORKSPACE_REPOSITORY_PORT, type WorkspaceRepositoryPort } from '../workspaces';
import { OUTBOX_PORT, type OutboxPort } from '../../shared/application/ports/outbox.port';
import {
  TRANSACTION_PORT,
  type TransactionPort,
} from '../../shared/application/ports/transaction.port';
import { isObjectIdHex } from '../../shared/domain/utils/object-id.util';
import type { ListCursor } from '../../shared/domain/utils/list-cursor';
import {
  InvalidCursorError,
  parseListCursor,
  encodeKeysetCursor,
} from '../../shared/domain/pagination/keyset-cursor';
import {
  type CursorMeta,
  createCursorPage,
} from '../../shared/domain/pagination/cursor-paginated.response';
import {
  compareGeneric,
  genericSortValue,
  isAfterGenericCursor,
} from '../../shared/domain/pagination/keyset-generic-memory.util';
import { projectMemberSortSpec } from './projects.utils';

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly users: UserRepositoryPort,
    @Inject(PROJECT_REPOSITORY_PORT)
    private readonly projects: ProjectRepositoryPort,
    @Inject(WORKSPACE_REPOSITORY_PORT)
    private readonly workspaces: WorkspaceRepositoryPort,
    @Inject(OUTBOX_PORT)
    private readonly outbox: OutboxPort,
    @Inject(TRANSACTION_PORT)
    private readonly tx: TransactionPort,
  ) {}

  /**
   * **Bước 3 — Rich Domain Model:** invariant "đã là thành viên" do entity
   * `Project.addMember()` bảo vệ → ném `ConflictError` với mã lỗi ổn định.
   */
  async addProjectMember(projectId: string, dto: AddProjectMemberInput): Promise<Project> {
    const project = await this.getProjectById(projectId);
    const target = await this.users.findByEmail(dto.email.trim().toLowerCase());
    if (!target) throw new NotFoundError(`Không tìm thấy người dùng với email: ${dto.email}`);

    const role = dto.role ?? 'viewer';
    // Entity tự kiểm tra invariant → ném ConflictError nếu đã là thành viên.
    project.addMember(target.id, role);

    await this.projects.addMember(projectId, { userId: target.id, role });
    return this.getProjectById(projectId);
  }

  /**
   * CASCADE — consumer của event `WORKSPACE_DELETED` (module `projects`).
   *
   * Vì sao cần:
   * Khi xóa workspace, các project bên trong **phải** bị xóa theo. Trước đây
   * `DeleteWorkspaceHandler` chỉ soft-delete chính workspace → project mồ côi vẫn
   * còn `deleted_at = null` và vẫn xuất hiện trong `GET /projects`.
   *
   * Vì sao dùng event mà không gọi trực tiếp:
   * Module `workspaces` **không được** import module `projects` (quy tắc CA8 —
   * cross-module import phải qua public contract, và CA9 — đồ thị phụ thuộc
   * module không được có chu trình; `projects` đã import `workspaces` nên chiều
   * ngược sẽ tạo chu trình).
   *
   * → Dùng mô hình sagá: module `workspaces` **phát** event, module `projects`
   * (chủ sở hữu collection `projects`) **tiêu thụ** và tự xóa dữ liệu của mình.
   *
   * Idempotent: chạy lại nhiều lần vẫn cho kết quả đúng (chỉ xóa project còn
   * sống), nên worker retry an toàn.
   */
  /**
   * Xóa mềm toàn bộ project thuộc workspace đã bị xóa.
   *
   * @returns Số project bị đánh dấu xóa (0 nếu workspace không có project
   *          hoặc đã xóa hết trước đó).
   */
  async cascadeWorkspaceProjects(workspaceId: string): Promise<number> {
    if (!/^[0-9a-fA-F]{24}$/.test(workspaceId)) {
      this.logger.warn(`Bo qua cascade: workspaceId khong hop le (${workspaceId})`);
      return 0;
    }
    const deleted = await this.projects.softDeleteByWorkspace(workspaceId);
    if (deleted > 0) {
      this.logger.log(
        `Cascade xoa ${deleted} project thuoc workspace ${workspaceId}`,
      );
    }
    return deleted;
  }

  /** Xử lý trực tiếp từ envelope event. */
  async handleEvent(eventType: string, payload: Record<string, unknown>): Promise<number> {
    if (eventType !== WORKSPACE_OUTBOX_EVENTS.DELETED) return 0;
    const raw = payload['workspace_id'] ?? payload['workspaceId'];
    const workspaceId = typeof raw === 'string' ? raw : '';
    if (!workspaceId) return 0;
    return this.cascadeWorkspaceProjects(workspaceId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "đúng 1 Owner" được entity
   * `Project.create()` đảm bảo — người tạo (hoặc `owner_id` được chỉ định)
   * luôn là thành viên role `owner` duy nhất.
   */
  async createProject(
    workspaceId: string,
    userId: string,
    dto: CreateProjectInput,
  ): Promise<Project> {
    const ws = await this.workspaces.findById(workspaceId);
    if (!ws) throw new NotFoundError('Không tìm thấy không gian làm việc');
    const dup = await this.projects.findOneByWorkspaceAndName(workspaceId, dto.name.trim());
    if (dup) throw new ConflictError('Tên project đã tồn tại trong workspace');

    // F1/F2 — Nếu chỉ định Project Owner thì phải là thành viên của workspace.
    let ownerId = userId;
    if (dto.owner_id && dto.owner_id !== userId) {
      const isWorkspaceMember =
        ws.ownerId === dto.owner_id || ws.members.some((m) => m.userId === dto.owner_id);
      if (!isWorkspaceMember) {
        throw new ValidationError(
          'owner_id không hợp lệ — Project Owner phải là thành viên của không gian làm việc',
        );
      }
      const ownerUser = await this.users.findById(dto.owner_id);
      if (!ownerUser) {
        throw new ValidationError('owner_id không tồn tại trong hệ thống');
      }
      ownerId = dto.owner_id;
    }

    const project = await this.projects.create({
      workspaceId,
      name: dto.name.trim(),
      description: dto.description ?? '',
      createdBy: userId,
      ownerId,
    });
    this.logger.log(
      `Tạo Project mới: ${project.name} (ID: ${project.id}) trong Workspace: ${workspaceId} — owner=${ownerId}`,
    );
    return project;
  }

  /**
   * ── Cascade xóa ────────────────────────────────────────────────────────────
   * Xóa project phải **kéo theo** dataset (và bản ghi + file R2). Module
   * `projects` không được import ngược module `datasets` (CA9) → dùng domain
   * event `PROJECT_DELETED`, module `datasets` tiêu thụ và tự xóa dữ liệu mình.
   *
   * ── OPEN-09 (Conflict #4): nguyên tử ─────────────────────────────────────
   * Ghi event `PROJECT_DELETED` **không còn là best-effort**. Nếu ghi event
   * thất bại ⇒ **rollback** luôn việc xoá mềm project ⇒ không bao giờ rơi vào
   * trạng thái "project đã xoá nhưng dataset mồ côi không được dọn".
   */
  async deleteProject(id: string): Promise<boolean> {
    const project = await this.getProjectById(id);

    // ── Ghi event + xoá mềm trong CÙNG một transaction ──────────────────
    // `withTransaction` của MongoDB tự rollback toàn bộ khi `fn` ném lỗi.
    const deleted = await this.tx.runInTransaction(async () => {
      const ok = await this.projects.softDelete(id);
      if (!ok) {
        this.logger.log(`Project ID: ${id} đã bị xóa trước đó — bỏ qua`);
        return false;
      }

      // Nghiêm (strict): lỗi ghi event ⇒ ném ra ⇒ rollback cả `softDelete`.
      await this.outbox.recordEvent({
        aggregate_type: 'PROJECT',
        aggregate_id: id,
        event_type: PROJECT_EVENTS.DELETED_CASCADE,
        payload: {
          project_id: id,
          project_name: project.name,
          workspace_id: project.workspaceId,
        },
        workspace_id: project.workspaceId,
        project_id: id,
      });

      return true;
    });

    if (deleted) {
      this.logger.log(`Đã xóa mềm Project ID: ${id} (đã phát event cascade)`);
    }
    return deleted;
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "chỉ `in_progress` mới lưu hoàn
   * tất" do entity `Project.markCompleted()` bảo vệ → `ValidationError`.
   */
  async markCompleted(projectId: string, expectedVersion?: number): Promise<boolean> {
    const project = await this.getProjectById(projectId);
    if (expectedVersion === undefined) {
      throw new ValidationError('Thiếu expectedVersion cho PROJ-12 (optimistic locking)');
    }
    // Entity tự kiểm tra invariant → ValidationError nếu chưa `in_progress`.
    project.markCompleted();

    const ok = await this.projects.markCompleted(projectId, expectedVersion);
    if (ok === null) {
      const actual = (await this.getProjectById(projectId).catch(() => project)).version;
      throw new ConflictError(
        'Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',
        { expectedVersion, actualVersion: actual },
      );
    }
    return ok;
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "không xoá được Project Owner"
   * do entity `Project.removeMember()` bảo vệ → `ValidationError` ổn định.
   */
  async removeProjectMember(projectId: string, memberUserId: string): Promise<Project> {
    const project = await this.getProjectById(projectId);
    // Entity tự kiểm tra invariant:
    //   - Không phải thành viên → NotFoundError.
    //   - Là Project Owner → ValidationError (phải nhượng quyền trước — PROJ-11).
    project.removeMember(memberUserId);

    await this.projects.removeMember(projectId, memberUserId);
    return this.getProjectById(projectId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** `status` **suy ra** từ `hasDataset`
   * (Phần 2 v11 §3.36.1) → entity `Project.setHasDataset()` tự tính lại trạng
   * thái, handler chỉ ghi kết quả xuống persistence.
   */
  async setHasDataset(projectId: string, hasDataset: boolean): Promise<boolean> {
    const project = await this.getProjectById(projectId);
    const previousStatus = project.status;

    // Entity suy ra lại `status` từ `hasDataset` (một nguồn sự thật duy nhất).
    project.setHasDataset(hasDataset);

    const ok = await this.projects.setHasDataset(projectId, hasDataset);
    if (project.status !== previousStatus) {
      await this.projects.setStatus(projectId, project.status);
    }
    return ok;
  }

  /**
   * **Bước 3 — Rich Domain Model:** toàn bộ quy tắc nhượng quyền nằm trong
   * entity `Project.transferOwnershipTo()`:
   *   - Chỉ Owner hiện tại được nhượng → `ForbiddenError`.
   *   - Không nhượng cho chính mình → `ValidationError`.
   *   - Mục tiêu phải là thành viên → `ValidationError`.
   */
  async transferProjectOwner(
    projectId: string,
    actorUserId: string,
    dto: TransferProjectOwnerInput,
  ): Promise<Project> {
    const project = await this.getProjectById(projectId);
    const target = await this.users.findByEmail(dto.email.trim().toLowerCase());
    if (!target) throw new NotFoundError(`Không tìm thấy người dùng với email: ${dto.email}`);

    // Entity tự kiểm tra invariant → ném ForbiddenError / ValidationError.
    project.transferOwnershipTo(actorUserId, target.id);

    const ok = await this.projects.transferOwner(projectId, target.id, dto.expectedVersion);
    if (ok === null) {
      const actual = (await this.getProjectById(projectId)).version;
      throw new ConflictError(
        'Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',
        { expectedVersion: dto.expectedVersion, actualVersion: actual },
      );
    }
    if (!ok) throw new NotFoundError('Nhượng quyền thất bại');
    this.logger.log(`PROJ-11 transfer owner ${projectId}: ${actorUserId} -> ${target.id}`);
    return this.getProjectById(projectId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "không đổi vai trò Owner tại đây"
   * do entity `Project.changeMemberRole()` bảo vệ.
   */
  async updateProjectMemberRole(
    projectId: string,
    memberUserId: string,
    dto: UpdateProjectMemberInput,
  ): Promise<Project> {
    const project = await this.getProjectById(projectId);
    // Entity tự kiểm tra invariant:
    //   - Không phải thành viên → NotFoundError.
    //   - Là Project Owner → ValidationError (dùng nhượng quyền — PROJ-11).
    project.changeMemberRole(memberUserId, dto.role);

    const okRole = await this.projects.updateMemberRole(
      projectId,
      memberUserId,
      dto.role,
      dto.expectedVersion,
    );
    if (okRole === null) {
      const actual = (await this.getProjectById(projectId)).version;
      throw new ConflictError(
        'Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',
        { expectedVersion: dto.expectedVersion, actualVersion: actual },
      );
    }
    return this.getProjectById(projectId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "tên không được rỗng / quá dài"
   * do entity `Project.rename()` bảo vệ → `ValidationError` có mã lỗi ổn định.
   */
  async updateProject(id: string, dto: UpdateProjectInput): Promise<Project> {
    const existing = await this.getProjectById(id);
    if (dto.name && dto.name.trim() !== existing.name) {
      const dup = await this.projects.findOneByWorkspaceAndName(
        existing.workspaceId,
        dto.name.trim(),
      );
      if (dup && dup.id !== id) {
        throw new ConflictError('Tên project đã tồn tại trong workspace');
      }
    }

    const { expectedVersion, ...patch } = dto;
    // Entity kiểm tra invariant trước khi ghi → ValidationError nếu tên rỗng/quá dài.
    existing.rename(patch.name, patch.description);

    const updated = await this.projects.updateById(id, patch, expectedVersion);
    if (!updated) {
      if (expectedVersion !== undefined) {
        const actual = (await this.getProjectById(id).catch(() => existing)).version;
        throw new ConflictError(
          'Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',
          { expectedVersion, actualVersion: actual },
        );
      }
      throw new NotFoundError('Không tìm thấy dự án để cập nhật');
    }
    return updated;
  }

  /**
   * **Bước 3 — Rich Domain Model:** trả về **entity** `Project` (không phải
   * record trần) → các handler khác có thể gọi hành vi của entity để kiểm tra
   * invariant trước khi ghi.
   */
  async getProjectById(id: string, touch = false): Promise<Project> {
    if (!isObjectIdHex(id)) throw new ValidationError('ID Dự án không hợp lệ');
    const project = await this.projects.findById(id);
    if (!project) throw new NotFoundError('Không tìm thấy dự án hoặc dự án đã bị xóa');
    if (touch) await this.projects.touchLastAccessed(id).catch(() => undefined);
    return project;
  }

  async getProjectsByWorkspace(workspaceId: string): Promise<Project[]> {
    const ws = await this.workspaces.findById(workspaceId);
    if (!ws) throw new NotFoundError('Không tìm thấy không gian làm việc');
    return this.projects.findByWorkspace(workspaceId);
  }

  async getWorkspaceName(workspaceId: string): Promise<string | null> {
    const ws = await this.workspaces.findById(workspaceId);
    return ws?.name ?? null;
  }

  /**
   * Danh sách project **toàn hệ thống** (không giới hạn theo workspace) —
   * dùng cho màn hình "Danh sách dự án" của người dùng.
   *
   */
  async listAllProjects(
    userId: string,
    workspaceIds: string[],
    q: ProjectListInput,
    /** `true` = quản trị viên hệ thống → xem toàn bộ project, không lọc quyền. */
    isAdmin = false,
  ): Promise<{ items: Project[]; meta: CursorMeta }> {
    const limit = Math.min(100, Math.max(1, Number(q.limit) || DEFAULT_LIMIT));
    const sort = q.sort || 'last_accessed';

    let cursor: ListCursor | undefined;
    try {
      cursor = parseListCursor(q.cursor, sort);
    } catch (e: unknown) {
      if (e instanceof InvalidCursorError) {
        throw new ValidationError(e.message);
      }
      throw e;
    }

    // Lớp phòng thủ: loại project thuộc workspace đã bị xóa.
    // Cascade event (`WORKSPACE_DELETED`) sẽ xóa project thật, nhưng giữa lúc
    // phát event và lúc worker xử lý, project mồ côi vẫn còn `deleted_at: null`
    // → nếu không lọc ở đây, người dùng vẫn thấy chúng.
    let excludedWorkspaceIds: string[] = [];
    try {
      excludedWorkspaceIds = await this.workspaces.findDeletedIds();
    } catch {
      // Lỗi hạ tầng → không chặn request; cascade event vẫn sẽ dọn dẹp.
      excludedWorkspaceIds = [];
    }

    const { items, nextCursor, hasMore } = await this.projects.findAllPaged(
      userId,
      workspaceIds,
      {
        ...q,
        sort,
        limit,
        cursor,
      },
      isAdmin,
      excludedWorkspaceIds,
    );
    return createCursorPage(items, limit, nextCursor, hasMore);
  }

  async listMembers(
    projectId: string,
    q: ProjectMembersListInput,
  ): Promise<{ items: ProjectMemberView[]; meta: CursorMeta }> {
    const project = await this.getProjectById(projectId);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || DEFAULT_LIMIT));
    const sort = q.sort || 'name_asc';

    let cursor: ListCursor | undefined;
    try {
      cursor = parseListCursor(q.cursor, sort);
    } catch (e: unknown) {
      if (e instanceof InvalidCursorError) {
        throw new ValidationError( e.message);
      }
      throw e;
    }

    const userIds = project.members.map((m) => m.userId);
    const profiles = await this.users.findByIds(userIds);
    const profileById = new Map(profiles.map((p) => [p.id, p]));

    let rows: ProjectMemberView[] = project.members.map((m) => {
      const p = profileById.get(m.userId);
      return {
        id: m.userId,
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt,
        email: p?.email ?? null,
        firstName: p?.firstName ?? null,
        lastName: p?.lastName ?? null,
        avatarUrl: p?.avatarUrl ?? null,
      };
    });

    if (q.role) rows = rows.filter((r) => r.role === q.role);

    if (q.search?.trim()) {
      const needle = q.search.trim().toLowerCase();
      rows = rows.filter((r) => {
        const haystack = [
          r.email ?? '',
          r.firstName ?? '',
          r.lastName ?? '',
          `${r.firstName ?? ''} ${r.lastName ?? ''}`,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(needle);
      });
    }

    const spec = projectMemberSortSpec(sort);
    rows = [...rows].sort((a, b) => compareGeneric(a, b, spec));

    const sliced = cursor ? rows.filter((r) => isAfterGenericCursor(r, cursor, spec)) : rows;
    const hasMore = sliced.length > limit;
    const page = hasMore ? sliced.slice(0, limit) : sliced;

    let nextCursor: string | null = null;
    if (hasMore) {
      const last = page[page.length - 1];
      if (last) {
        const sv = genericSortValue(last, spec.accessor);
        nextCursor = encodeKeysetCursor({
          s: sort,
          k: sv.value,
          n: sv.isNull ? 1 : 0,
          id: last.id,
        });
      }
    }

    return createCursorPage(page, limit, nextCursor, hasMore);
  }

  async listProjectsByWorkspace(
    workspaceId: string,
    q: ProjectListInput,
  ): Promise<{ items: Project[]; meta: CursorMeta }> {
    const ws = await this.workspaces.findById(workspaceId);
    if (!ws) throw new NotFoundError('Không tìm thấy không gian làm việc');

    const limit = Math.min(100, Math.max(1, Number(q.limit) || DEFAULT_LIMIT));
    const sort = q.sort || 'last_accessed';

    let cursor: ListCursor | undefined;
    try {
      cursor = parseListCursor(q.cursor, sort);
    } catch (e: unknown) {
      if (e instanceof InvalidCursorError) {
        throw new ValidationError(e.message);
      }
      throw e;
    }

    const { items, nextCursor, hasMore } = await this.projects.findByWorkspacePaged(workspaceId, {
      ...q,
      sort,
      limit,
      cursor,
    });
    return createCursorPage(items, limit, nextCursor, hasMore);
  }

  async resolveUserProjectRole(
    projectId: string,
    userId: string,
    workspaceRole?: 'owner' | 'member' | null,
  ): Promise<'owner' | 'member' | 'viewer' | null> {
    if (!isObjectIdHex(projectId)) return null;
    const project = await this.projects.findById(projectId);
    if (!project) return null;
    const role = project.roleOf(userId);
    if (role) return role;
    if (workspaceRole === 'member') return 'viewer';
    if (workspaceRole === 'owner') return 'owner';
    return null;
  }
}
