/** WORKSPACES — Service (Template Simple). */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  WORKSPACE_REPOSITORY_PORT,
  type WorkspaceRepositoryPort,
  type Workspace,
  AddWorkspaceMemberInput,
  CreateWorkspaceInput,
  MAX_WORKSPACES_PER_USER,
  WORKSPACE_EVENTS,
  TransferWorkspaceOwnerInput,
  UpdateWorkspaceInput,
  type WorkspaceMembersListInput,
  type WorkspaceMemberView,
  DEFAULT_LIMIT,
  type WorkspaceListInput,
} from './workspaces.types';
import { USER_REPOSITORY_PORT, type UserRepositoryPort } from '../users';
import { EMAIL_SENDER_PORT, type EmailSenderPort } from '../../shared/application/ports/email.port';
import { workspaceInvitationTemplate } from '../../shared/domain/utils/email-templates';
import {
  RateLimitExceededError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/domain/errors';
import { OUTBOX_PORT, type OutboxPort } from '../../shared/application/ports/outbox.port';
import {
  TRANSACTION_PORT,
  type TransactionPort,
} from '../../shared/application/ports/transaction.port';
import { isObjectIdHex } from '../../shared/domain/utils/object-id.util';
import type { CurrentUser } from '../../shared/domain/security/current-user';
import type { ListCursor } from '../../shared/domain/utils/list-cursor';
import {
  InvalidCursorError,
  encodeKeysetCursor,
  parseListCursor,
} from '../../shared/domain/pagination/keyset-cursor';
import {
  compareGeneric,
  genericSortValue,
  isAfterGenericCursor,
} from '../../shared/domain/pagination/keyset-generic-memory.util';
import {
  type CursorMeta,
  createCursorPage,
} from '../../shared/domain/pagination/cursor-paginated.response';
import { memberSortSpec } from './workspaces.utils';
import {
  compareBySort,
  isAfterCursor,
  sortValueOf,
} from '../../shared/domain/pagination/keyset-memory.util';

/** Kết quả thêm thành viên — phân biệt "thêm trực tiếp" và "đã gửi lời mời". */
export interface AddMemberResult {
  workspace: Workspace;
  /** `true` nếu email chưa có tài khoản và đã gửi lời mời. */
  invited: boolean;
}

@Injectable()
export class WorkspacesService {
  private readonly logger = new Logger(WorkspacesService.name);

  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly users: UserRepositoryPort,
    @Inject(WORKSPACE_REPOSITORY_PORT)
    private readonly workspaces: WorkspaceRepositoryPort,
    @Optional()
    @Inject(EMAIL_SENDER_PORT)
    private readonly email: EmailSenderPort,
    @Inject(OUTBOX_PORT)
    private readonly outbox: OutboxPort,
    @Inject(TRANSACTION_PORT)
    private readonly tx: TransactionPort,
  ) {}

  /**
   * Luồng (WS-07 — Phần 2 v11 §3.38 "WS-07 Thêm thành viên Workspace"):
   *   1. Workspace không tồn tại → `NotFoundError` (mã `NOT_FOUND`).
   *   2. Email đã có tài khoản → thêm thành viên ngay (role theo yêu cầu).
   *      - Đã là thành viên → `ConflictError` (mã `CONFLICT`).
   *   3. Email CHƯA có tài khoản → **gửi lời mời qua email** (không báo lỗi).
   *      Người được mời đăng ký rồi sẽ được thêm vào workspace.
   *
   * Quy tắc bắt buộc:
   *   - Lời mời workspace là email **bắt buộc** (Phần 9 v3 §3.5.5).
   *   - Lỗi gửi email **không** làm fail thao tác chính → log cảnh báo.
   *   - KHÔNG log nội dung email (Phần 9 v3 §3.5.5 quy tắc 2).
   */
  async addMember(
    workspaceId: string,
    dto: AddWorkspaceMemberInput,
    invitedByUserId?: string,
  ): Promise<AddMemberResult> {
    const workspace = await this.getWorkspaceById(workspaceId);
    const role = dto.role ?? 'member';
    const targetUser = await this.users.findByEmail(dto.email);

    // ── Trường hợp 1: email chưa có tài khoản → gửi lời mời ──────────────
    if (!targetUser) {
      await this.sendInvitation(workspace, dto.email, role, invitedByUserId);
      return { workspace, invited: true };
    }

    // ── Trường hợp 2: đã có tài khoản → thêm thành viên trực tiếp ─────────
    const targetUserIdStr = targetUser.id;

    // Entity tự kiểm tra invariant → ném ConflictError nếu đã là thành viên.
    workspace.addMember(targetUserIdStr, role === 'owner' ? 'member' : role);

    await this.workspaces.addMember(workspaceId, {
      userId: targetUserIdStr,
      role: role === 'owner' ? 'member' : role,
      joinedAt: new Date(),
    });
    return {
      workspace: await this.getWorkspaceById(workspaceId),
      invited: false,
    };
  }

  /**
   * Gửi email lời mời thành viên.
   *
   * Lỗi gửi **không** làm fail thao tác chính — chỉ log cảnh báo
   * (Phần 9 v3 §3.5.5 quy tắc 3).
   */
  private async sendInvitation(
    workspace: Workspace,
    email: string,
    role: 'owner' | 'member',
    invitedByUserId?: string,
  ): Promise<void> {
    if (!this.email?.isConfigured()) {
      this.logger.warn(
        `[WS-07] Chưa cấu hình SMTP — không gửi được lời mời cho ${email}. ` +
          'Cần đặt SMTP_HOST/SMTP_USER/SMTP_PASS.',
      );
      return;
    }

    let inviterName = 'Quản trị viên';
    if (invitedByUserId) {
      const inviter = await this.users.findById(invitedByUserId).catch(() => null);
      if (inviter) {
        inviterName = [inviter.firstName, inviter.lastName].filter(Boolean).join(' ').trim();
      }
    }

    const draft = workspaceInvitationTemplate(
      workspace.name,
      role,
      inviterName || 'Quản trị viên',
      `${this.appUrl()}/workspaces`,
    );
    try {
      const ok = await this.email.send({
        to: email,
        template: 'workspace_invitation',
        subject: draft.subject,
        html: draft.html,
        text: draft.text,
      });
      if (ok) {
        this.logger.log(`[WS-07] Đã gửi lời mời workspace "${workspace.name}" tới ${email}.`);
      } else {
        this.logger.warn(`[WS-07] Gửi lời mời workspace tới ${email} không thành công.`);
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[WS-07] Lỗi khi gửi lời mời workspace tới ${email}: ${msg}`);
    }
  }

  /** URL gốc của ứng dụng web — dùng cho link trong email. */
  private appUrl(): string {
    const configured = process.env.APP_URL?.trim();
    if (configured) return configured.replace(/\/+$/, '');
    const cors = process.env.CORS_ORIGIN?.trim();
    if (cors) return cors.replace(/\/+$/, '');
    return 'http://localhost:5173';
  }

  /**
   * Luồng (WS-01 — Phần 2 v11 §3.38):
   *   1. Tạo workspace, người tạo là Owner.
   *   2. Thêm các thành viên được mời kèm lúc tạo:
   *      - Email đã có tài khoản → thêm thành viên trực tiếp.
   *      - Email CHƯA có tài khoản → **gửi lời mời qua email** (không báo lỗi 400).
   *
   * Quy tắc bắt buộc:
   *   - Lời mời workspace là email **bắt buộc** (Phần 9 v3 §3.5.5).
   *   - Lỗi gửi email **không** làm fail thao tác chính → log cảnh báo.
   */
  async createWorkspace(userId: string, dto: CreateWorkspaceInput): Promise<Workspace> {
    // ── Quota: tối đa MAX_WORKSPACES_PER_USER workspace do user làm chủ ──────
    // Chống lạm dụng tạo hàng loạt workspace để spam lời mời qua email.
    // Admin (quản trị viên hệ thống) không bị giới hạn.
    const creator = await this.users.findById(userId);
    if (creator && creator.role !== 'admin') {
      const ownedCount = await this.workspaces.countOwnedByUser(userId);
      if (ownedCount >= MAX_WORKSPACES_PER_USER) {
        throw new RateLimitExceededError(
          `Bạn đã đạt giới hạn ${MAX_WORKSPACES_PER_USER} không gian làm việc ` +
            `(hiện có ${ownedCount}). Hãy xoá bớt workspace không dùng hoặc liên hệ quản trị viên.`,
          { currentCount: ownedCount, max: MAX_WORKSPACES_PER_USER },
        );
      }
    }

    const workspace = await this.workspaces.create({
      name: dto.name,
      description: dto.description ?? '',
      ownerId: userId,
    });

    // H2 — Thêm các thành viên được mời kèm lúc tạo workspace.
    // Email chưa có tài khoản → gửi lời mời (không tạo "pending" ẩn).
    const emails = Array.from(
      new Set((dto.member_emails ?? []).map((e) => e.trim().toLowerCase())),
    );
    if (emails.length > 0) {
      const creatorEmail = creator?.email.toLowerCase();
      const inviterName = creator
        ? [creator.firstName, creator.lastName].filter(Boolean).join(' ').trim()
        : '';
      const invitedEmails: string[] = [];
      const targets: { id: string; email: string }[] = [];
      for (const email of emails) {
        if (creatorEmail && email === creatorEmail) continue;
        const u = await this.users.findByEmail(email);
        if (!u) {
          invitedEmails.push(email);
          continue;
        }
        targets.push({ id: u.id, email });
      }
      for (const t of targets) {
        await this.workspaces.addMember(workspace.id, {
          userId: t.id,
          role: 'member',
          joinedAt: new Date(),
        });
      }
      for (const email of invitedEmails) {
        await this.sendInvitationForCreateWorkspace(workspace, email, 'member', inviterName);
      }
    }

    this.logger.log(
      `Tạo Workspace mới: ${workspace.name} (ID: ${workspace.id}) bởi User: ${userId}`,
    );
    return this.workspaces.findById(workspace.id).then((w) => w ?? workspace);
  }

  /**
   * Gửi email lời mời thành viên.
   *
   * Lỗi gửi **không** làm fail thao tác chính — chỉ log cảnh báo
   * (Phần 9 v3 §3.5.5 quy tắc 3).
   */
  private async sendInvitationForCreateWorkspace(
    workspace: Workspace,
    email: string,
    role: 'owner' | 'member',
    inviterName: string,
  ): Promise<void> {
    if (!this.email?.isConfigured()) {
      this.logger.warn(
        `[WS-01] Chưa cấu hình SMTP — không gửi được lời mời cho ${email}. ` +
          'Cần đặt SMTP_HOST/SMTP_USER/SMTP_PASS.',
      );
      return;
    }
    const draft = workspaceInvitationTemplate(
      workspace.name,
      role,
      inviterName || 'Quản trị viên',
      `${this.appUrl()}/workspaces`,
    );
    try {
      const ok = await this.email.send({
        to: email,
        template: 'workspace_invitation',
        subject: draft.subject,
        html: draft.html,
        text: draft.text,
      });
      if (ok) {
        this.logger.log(`[WS-01] Đã gửi lời mời workspace "${workspace.name}" tới ${email}.`);
      } else {
        this.logger.warn(`[WS-01] Gửi lời mời workspace tới ${email} không thành công.`);
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[WS-01] Lỗi khi gửi lời mời workspace tới ${email}: ${msg}`);
    }
  }

  /**
   * ── Cascade xóa ────────────────────────────────────────────────────────────
   * Xóa workspace phải **kéo theo** project bên trong. Trước đây chỉ workspace
   * bị soft-delete → project mồ côi vẫn còn và vẫn hiện trong `GET /projects`.
   *
   * Module `workspaces` **không được** import module `projects` (CA9 — đồ thị
   * phụ thuộc module không có chu trình; `projects` đã import `workspaces`).
   * → Dùng domain event: handler **phát** `WORKSPACE_DELETED` vào outbox, module
   * `projects` **tiêu thụ** và tự xóa project của mình (mô hình sagá).
   *
   * Ngoài ra vẫn có **lớp phòng thủ ở tầng query**: `findAllPaged` loại project
   * có workspace cha đã xoá, nên người dùng không thấy project mồ côi dù event
   * chưa được xử lý.
   *
   * ── OPEN-09 (Conflict #4): nguyên tử + nghiêm ──────────────────────────────
   * Ghi event `WORKSPACE_DELETED` **không còn là best-effort**. Nếu ghi event
   * thất bại ⇒ **rollback** luôn việc xoá mềm workspace ⇒ không bao giờ rơi vào
   * trạng thái "workspace đã xoá nhưng project bên trong không được dọn".
   */
  async deleteWorkspace(id: string): Promise<boolean> {
    const workspace = await this.getWorkspaceById(id);

    // ── Ghi event + xoá mềm trong CÙNG một transaction ──────────────────
    const deleted = await this.tx.runInTransaction(async () => {
      const ok = await this.workspaces.softDelete(id);
      if (!ok) {
        this.logger.log(`Workspace ID: ${id} đã bị xóa trước đó — bỏ qua`);
        return false;
      }

      // Nghiêm (strict): lỗi ghi outbox ⇒ ném ra ⇒ rollback cả `softDelete`.
      await this.outbox.recordEvent({
        aggregate_type: 'WORKSPACE',
        aggregate_id: id,
        event_type: WORKSPACE_EVENTS.DELETED,
        payload: {
          workspace_id: id,
          workspace_name: workspace.name,
        },
        workspace_id: id,
      });

      return true;
    });

    if (deleted) {
      this.logger.log(`Đã xóa mềm Workspace ID: ${id} (đã phát event cascade)`);
    }
    return deleted;
  }

  /**
   * ── Nghiêm (strict) — không nuốt lỗi ─────────────────────────────────────
   * Trước đây `execute()` nuốt lỗi (`.catch(() => undefined)`) ⇒ khi cập nhật
   * `storage_used` thất bại (MongoDB down, session hết hạn…) **không ai biết**,
   * dung lượng workspace vĩnh viễn lệch khỏi thực tế ⇒ người dùng bị chặn
   * upload oan (vượt quota giả) hoặc được phép upload vô hạn (quota lỗ).
   *
   * Nay lỗi được **ném ra** ⇒ trong luồng transaction (OPEN-09) sẽ rollback
   * toàn bộ thao tác chính; trong luồng event/cascade sẽ kích hoạt retry của
   * Inbox. Đây là hợp đồng "lỗi phải nhìn thấy được".
   */
  async incrementStorageUsed(workspaceId: string, deltaBytes: number): Promise<void> {
    await this.workspaces.addStorageUsed(workspaceId, deltaBytes);
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "Owner phải nhượng quyền trước
   * khi rời" do entity `Workspace.leave()` bảo vệ.
   */
  async leaveWorkspace(workspaceId: string, userId: string): Promise<{ left: boolean }> {
    const workspace = await this.getWorkspaceById(workspaceId);

    // Entity tự kiểm tra invariant → ném ValidationError / NotFoundError.
    workspace.leave(userId);

    await this.workspaces.removeMember(workspaceId, userId);
    return { left: true };
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "không xoá được Owner" và
   * "user phải là thành viên" do chính entity `Workspace` bảo vệ
   * (`removeMember()`), không nằm ở handler nữa.
   */
  async removeMember(workspaceId: string, memberUserId: string): Promise<Workspace> {
    const workspace = await this.getWorkspaceById(workspaceId);

    // Entity tự kiểm tra invariant → ném ValidationError / NotFoundError.
    workspace.removeMember(memberUserId);

    await this.workspaces.removeMember(workspaceId, memberUserId);
    return this.getWorkspaceById(workspaceId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** trước đây handler phải **đoán** lỗi bằng
   * cách bắt `Error` rồi dò chuỗi message (`message.includes('nhượng quyền')`).
   * Nay entity tự ném `ForbiddenError` / `ValidationError` với mã lỗi ổn định —
   * không còn phụ thuộc vào nội dung message tiếng Việt.
   */
  async transferOwner(
    workspaceId: string,
    actorUserId: string,
    dto: TransferWorkspaceOwnerInput,
  ): Promise<Workspace> {
    const workspace = await this.getWorkspaceById(workspaceId);
    const targetUser = await this.users.findByEmail(dto.email);
    if (!targetUser)
      throw new NotFoundError(`Không tìm thấy người dùng với email: ${dto.email}`);
    const targetId = targetUser.id;

    // Entity tự kiểm tra invariant → ném ForbiddenError / ValidationError.
    workspace.transferOwnershipTo(actorUserId, targetId);

    const ok = await this.workspaces.transferOwner(workspaceId, targetId, dto.expectedVersion);
    if (ok === null) {
      const actual = (await this.getWorkspaceById(workspaceId)).version;
      throw new ConflictError(
        'Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',
        { expectedVersion: dto.expectedVersion, actualVersion: actual },
      );
    }
    if (!ok) throw new NotFoundError('Nhượng quyền thất bại');
    this.logger.log(`WS-09 transfer owner ${workspaceId}: ${actorUserId} -> ${targetId}`);
    return this.getWorkspaceById(workspaceId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** invariant "tên không được rỗng / quá dài"
   * do entity `Workspace.rename()` bảo vệ.
   */
  async updateWorkspace(id: string, dto: UpdateWorkspaceInput): Promise<Workspace> {
    const existing = await this.getWorkspaceById(id);
    const { expectedVersion, ...patch } = dto;

    // Entity kiểm tra invariant trước khi ghi → ValidationError nếu tên rỗng/quá dài.
    existing.rename(patch.name, patch.description);

    const updated = await this.workspaces.updateById(id, patch, expectedVersion);
    if (!updated) {
      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        throw new ConflictError(
          'Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',
          {
            expectedVersion,
            actualVersion: (await this.getWorkspaceById(id).catch(() => existing))
              .version,
          },
        );
      }
      throw new NotFoundError('Không tìm thấy không gian làm việc để cập nhật');
    }
    return updated;
  }

  async checkWorkspaceUploadQuota(workspaceId: string, incomingBytes: number, quotaBytes: number): Promise<void> {
    const ws = await this.getWorkspaceById(workspaceId);
    const used = ws.storageUsedBytes ?? 0;
    if (used + incomingBytes > quotaBytes) {
      throw new RateLimitExceededError(
        `Vượt quota workspace: đã dùng ${used}B + thêm ${incomingBytes}B > giới hạn ${quotaBytes}B (§3.8: 500 MB/workspace)`,
        { usedBytes: used, incomingBytes, quotaBytes },
      );
    }
  }

  async getWorkspaceById(id: string, touch = false): Promise<Workspace> {
    if (!isObjectIdHex(id)) throw new ValidationError('ID Không gian làm việc không hợp lệ');
    const workspace = await this.workspaces.findById(id);
    if (!workspace)
      throw new NotFoundError('Không tìm thấy không gian làm việc hoặc đã bị xóa');
    if (touch) await this.workspaces.touchLastAccessed(id).catch(() => undefined);
    return workspace;
  }

  async getWorkspaces(user: CurrentUser): Promise<Workspace[]> {
    if (user.role === 'admin') return this.workspaces.findAllActive();
    return this.workspaces.findByUser(user.userId);
  }

  async listMembers(
    workspaceId: string,
    q: WorkspaceMembersListInput,
  ): Promise<{ items: WorkspaceMemberView[]; meta: CursorMeta }> {
    const workspace = await this.getWorkspaceById(workspaceId);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || DEFAULT_LIMIT));
    const sort = q.sort || 'name_asc';

    let cursor: ListCursor | undefined;
    try {
      cursor = parseListCursor(q.cursor, sort);
    } catch (e: unknown) {
      if (e instanceof InvalidCursorError) {
        throw new ValidationError(e.message);
      }
      throw e;
    }

    // Populate hồ sơ (tên/email) cho các thành viên — E6.
    const userIds = workspace.members.map((m) => m.userId);
    const profiles = await this.users.findByIds(userIds);
    const profileById = new Map(profiles.map((p) => [p.id, p]));

    let rows: WorkspaceMemberView[] = workspace.members.map((m) => {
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

    // Lọc theo vai trò.
    if (q.role) rows = rows.filter((r) => r.role === q.role);

    // Tìm kiếm theo tên/email (partial, không phân biệt hoa/thường).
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

    const spec = memberSortSpec(sort);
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

  async listWorkspaces(
    user: CurrentUser,
    q: WorkspaceListInput,
  ): Promise<{ items: Workspace[]; meta: CursorMeta }> {
    const limit = Math.min(100, Math.max(1, Number(q.limit) || DEFAULT_LIMIT));
    const sort = q.sort || 'last_accessed';

    // Cursor phải khớp với tham số sort hiện tại.
    let cursor: ListCursor | undefined;
    try {
      cursor = parseListCursor(q.cursor, sort);
    } catch (e: unknown) {
      if (e instanceof InvalidCursorError) {
        throw new ValidationError(e.message);
      }
      throw e;
    }

    if (user.role === 'admin') {
      // Admin xem toàn bộ workspace — vẫn phân trang keyset, nhưng logic lọc/sắp
      // xếp được thực hiện trong bộ nhớ (quy mô dataset nhỏ hơn người dùng thường).
      const all = await this.workspaces.findAllActive();
      let items = all;
      if (q.search?.trim()) {
        const s = q.search.trim().toLowerCase();
        items = items.filter((w) => w.name.toLowerCase().includes(s));
      }
      if (q.role === 'owner') items = items.filter((w) => w.ownerId === user.userId);
      if (q.role === 'member') items = items.filter((w) => w.ownerId !== user.userId);
      items = [...items].sort((a, b) => compareBySort(a, b, sort));

      const sliced = cursor ? items.filter((w) => isAfterCursor(w, cursor, sort)) : items;
      const hasMore = sliced.length > limit;
      const page = hasMore ? sliced.slice(0, limit) : sliced;
      const last = page[page.length - 1];
      const nextCursor =
        hasMore && last
          ? ((): string => {
              const sv = sortValueOf(last, sort);
              return encodeKeysetCursor({
                s: sort,
                k: sv.value,
                n: sv.isNull ? 1 : 0,
                id: last.id,
              });
            })()
          : null;

      return createCursorPage(page, limit, nextCursor, hasMore);
    }

    const { items, nextCursor, hasMore } = await this.workspaces.findByUserPaged(user.userId, {
      ...q,
      sort,
      limit,
      cursor,
    });
    return createCursorPage(items, limit, nextCursor, hasMore);
  }

  async resolveUserWorkspaceRole(workspaceId: string, userId: string): Promise<'owner' | 'member' | null> {
    if (!isObjectIdHex(workspaceId)) return null;
    const workspace = await this.workspaces.findById(workspaceId);
    if (!workspace) return null;
    if (workspace.ownerId === userId) return 'owner';
    const member = workspace.members.find((m) => m.userId === userId);
    if (!member) return null;
    if ((member.role as string) === 'editor' || (member.role as string) === 'viewer')
      return 'member';
    return member.role as 'owner' | 'member';
  }
}
