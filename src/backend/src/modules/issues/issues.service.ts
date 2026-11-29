/** ISSUES — Service (Template Simple). */
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  ISSUE_REPORT_REPOSITORY_PORT,
  type CreateIssueRecord,
  type IssueReportRepositoryPort,
  IssueReport,
  CreateIssueInput,
  type IssueStatus,
  AdminListIssuesInput,
  type IssueListQuery,
  ListIssuesInput,
} from './issues.types';
import { isObjectIdHex, newObjectIdHex } from '../../shared/domain/utils/object-id.util';
import { toResponse, dispatchViaPorts } from './issues.utils';
import {
  ValidationError,
  ConflictError,
  NotFoundError,
  ForbiddenError,
  DomainError,
  ERROR_CODES,
} from '../../shared/domain/errors';
import { STORAGE_PORT, type StoragePort } from '../../shared/application/ports/storage.port';
import { NOTIFICATION_REPOSITORY_PORT, type NotificationRepositoryPort } from '../notifications';
import { REALTIME_PORT, type RealtimePort } from '../realtime';
import { USER_REPOSITORY_PORT, type UserRepositoryPort } from '../users';
import { randomBytes } from 'crypto';
import { Readable } from 'stream';
import { CursorCodec } from '../../shared/domain/pagination/cursor-codec';

@Injectable()
export class IssuesService {
  constructor(
    @Inject(ISSUE_REPORT_REPOSITORY_PORT)
    private readonly repo: IssueReportRepositoryPort,
    @Optional()
    @Inject(STORAGE_PORT)
    private readonly storage: StoragePort,
    @Inject(NOTIFICATION_REPOSITORY_PORT)
    private readonly notifications: NotificationRepositoryPort,
    @Inject(USER_REPOSITORY_PORT)
    private readonly users: UserRepositoryPort,
    @Optional()
    @Inject(REALTIME_PORT)
    private readonly realtime: RealtimePort,
  ) {}

  /**
   * **Bước 3 — Rich Domain Model:** dùng `IssueReport.create()` để áp dụng
   * invariant (loại hợp lệ, title ≤ 200, description ≤ 5000) — handler chỉ
   * chuẩn hoá input thô (workspaceId/occurredAt) rồi giao cho domain.
   */
  async createReport(userId: string, dto: CreateIssueInput): Promise<Record<string, unknown>> {
    let workspaceId: string | null = null;
    if (dto.workspaceId) {
      if (!isObjectIdHex(dto.workspaceId)) {
        throw new ValidationError('workspaceId không hợp lệ');
      }
      workspaceId = dto.workspaceId;
    }
    let occurredAt: Date | null = null;
    if (dto.occurredAt) {
      const d = new Date(dto.occurredAt);
      if (Number.isNaN(d.getTime())) throw new ValidationError('occurredAt không hợp lệ');
      occurredAt = d;
    }

    // Entity kiểm tra invariant nghiệp vụ.
    const entity = IssueReport.create({
      id: newObjectIdHex(),
      userId,
      workspaceId,
      issueType: dto.issueType,
      title: dto.title,
      description: dto.description,
      context: {
        apiPath: dto.apiPath ?? null,
        errorMessage: dto.errorMessage ?? null,
        occurredAt,
      },
    });

    const input: CreateIssueRecord = {
      userId: entity.userId,
      workspaceId: entity.workspaceId,
      issueType: entity.issueType,
      title: entity.title,
      description: entity.description,
      context: entity.context,
    };
    const doc = await this.repo.create(input);
    return toResponse(doc);
  }

  async updateMyReport(
    userId: string,
    id: string,
    input: {
      title?: string;
      description?: string;
      removeAttachmentIds?: string[];
      expectedVersion: number;
    },
  ): Promise<Record<string, unknown>> {
    const existing = await this.repo.findByIdForUser(id, userId);
    if (!existing) throw new NotFoundError('Không tìm thấy báo cáo sự cố');
    if (existing.version !== input.expectedVersion) {
      throw new ConflictError('Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',);
    }
    // Chỉ gỡ được tệp đính kèm đang thực sự thuộc báo cáo này.
    const ownedAttachments = new Map((existing.attachments ?? []).map((a) => [String(a.id), a]));
    const removeAttachmentIds = (input.removeAttachmentIds ?? []).filter((aid) =>
      ownedAttachments.has(String(aid)),
    );

    // Entity áp dụng invariant "chỉ sửa được khi needs_info" + giới hạn độ dài
    // và chuyển trạng thái về `in_progress` (luồng "gửi lại sau khi bổ sung").
    existing.updateByUser({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(removeAttachmentIds.length > 0 ? { removeAttachmentIds } : {}),
    });

    const updated = await this.repo.updateByUser(id, {
      userId,
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(removeAttachmentIds.length > 0 ? { removeAttachmentIds } : {}),
      expectedVersion: input.expectedVersion,
    });
    if (!updated) {
      throw new ConflictError('Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',);
    }

    // Dọn tệp đính kèm đã gỡ khỏi storage (best-effort — không chặn luồng chính).
    for (const aid of removeAttachmentIds) {
      const att = ownedAttachments.get(String(aid));
      const key = att?.storageKey;
      if (!key || !this.storage) continue;
      try {
        await this.storage.deleteFile(key);
      } catch {
        // Bỏ qua — tệp orphan sẽ được dọn bởi tiến trình bảo trì storage.
      }
    }

    return toResponse(updated);
  }

  async updateStatus(
    id: string,
    role: string,
    status: IssueStatus,
    expectedVersion: number,
  ): Promise<Record<string, unknown>> {
    if (role !== 'admin')
      throw new ForbiddenError('Chỉ quản trị viên được đổi trạng thái báo cáo');
    const existing = await this.repo.findById(id);
    if (!existing) throw new NotFoundError('Không tìm thấy báo cáo sự cố');
    // Entity kiểm tra luồng chuyển trạng thái hợp lệ (5 trạng thái, 8 transition).
    existing.transitionTo(status);
    const updated = await this.repo.updateStatus(id, status, expectedVersion);
    if (!updated) {
      throw new ConflictError('Bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại (version lệch)',);
    }
    // `needs_info` = admin yêu cầu user bổ sung thông tin (luồng mới).
    // `new` giữ lại để tương thích ngược với luồng cũ (in_progress → new).
    if (status === 'needs_info' || status === 'new') {
      await dispatchViaPorts(this.notifications, this.users, this.realtime, {
        userId: updated.userId,
        type: 'issue_needs_info',
        title: 'Báo cáo của bạn cần bổ sung thông tin',
        summary: `Báo cáo "${updated.title}" cần bổ sung thêm thông tin.`,
        targetId: updated.id,
        isMandatory: true,
      });
    } else if (status === 'resolved') {
      await dispatchViaPorts(this.notifications, this.users, this.realtime, {
        userId: updated.userId,
        type: 'issue_resolved',
        title: 'Báo cáo sự cố đã được xử lý',
        summary: `Báo cáo "${updated.title}" đã được xử lý.`,
        targetId: updated.id,
        isMandatory: false,
      });
    }
    return toResponse(updated);
  }

  async uploadAttachment(
    userId: string,
    role: string,
    issueId: string,
    file: { filename: string; mimeType: string; size: number; stream: Readable },
  ): Promise<Record<string, unknown>> {
    const doc = await this.repo.findById(issueId);
    if (!doc) throw new NotFoundError('Không tìm thấy báo cáo sự cố');
    this.assertAttachmentAccess(doc, userId, role);
    const allowed: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'application/pdf': 'pdf',
    };
    const ext = allowed[file.mimeType];
    if (!ext) {
      const err = new DomainError(ERROR_CODES.UNSUPPORTED_MEDIA_TYPE, `Định dạng tệp không được hỗ trợ: ${file.mimeType}. Chỉ chấp nhận png/jpg/pdf.`);
      throw err;
    }
    if (file.size > 10 * 1024 * 1024) {
      const err = new DomainError(ERROR_CODES.ATTACHMENT_TOO_LARGE, 'Tệp đính kèm vượt quá 10MB');
      throw err;
    }
    if ((doc.attachments ?? []).length >= 3) {
      throw new ValidationError('Mỗi báo cáo chỉ được đính kèm tối đa 3 tệp');
    }
    if (!this.storage) throw new ValidationError('Storage chưa sẵn sàng');
    const attachmentId = randomBytes(12).toString('hex');
    const key = `issue_attachments/${issueId}/${attachmentId}.${ext}`;
    await this.storage.uploadStream(key, file.stream, file.mimeType);
    const updated = await this.repo.addAttachment(issueId, {
      id: attachmentId,
      filename: file.filename.slice(0, 255),
      storageKey: key,
      sizeBytes: file.size,
      contentType: file.mimeType,
    });
    if (!updated) throw new NotFoundError('Không tìm thấy báo cáo sự cố');
    return toResponse(updated);
  }

  private assertAttachmentAccess(doc: IssueReport, userId: string, role: string): void {
    if (role === 'admin') return;
    if (doc.userId !== userId) {
      throw new NotFoundError('Không tìm thấy tệp đính kèm');
    }
  }

  /**
   * **Bước 3 — Rich Domain Model:** đọc metadata từ entity `IssueReport`.
   * `storageKey` chỉ dùng nội bộ để tải file — **không** trả ra API.
   */
  async downloadAttachment(
    userId: string,
    role: string,
    issueId: string,
    attachmentId: string,
  ): Promise<{
    stream: Readable;
    filename: string;
    contentType: string;
    sizeBytes: number;
    workspaceId: string | null;
  }> {
    const doc = isObjectIdHex(issueId)
      ? role === 'admin'
        ? await this.repo.findById(issueId)
        : await this.repo.findByIdForUser(issueId, userId)
      : null;
    if (!doc) throw new NotFoundError('Không tìm thấy tệp đính kèm');
    const att = (doc.attachments ?? []).find(
      (a) => String(a.id) === String(attachmentId),
    );
    if (!att) throw new NotFoundError('Không tìm thấy tệp đính kèm');
    const storageKey = att.storageKey;
    if (!storageKey || !this.storage) throw new NotFoundError('Không tìm thấy tệp đính kèm');
    const stream = await this.storage.downloadStream(storageKey);
    return {
      stream,
      filename: att.filename,
      contentType: att.contentType || 'application/octet-stream',
      sizeBytes: att.sizeBytes,
      workspaceId: doc.workspaceId,
    };
  }

  async getForAdmin(id: string, role: string): Promise<Record<string, unknown>> {
    if (role !== 'admin')
      throw new ForbiddenError('Chỉ quản trị viên được xem báo cáo của người khác');
    const doc = await this.repo.findById(id);
    if (!doc) throw new NotFoundError('Không tìm thấy báo cáo sự cố');
    return toResponse(doc);
  }

  async getMine(userId: string, id: string): Promise<Record<string, unknown>> {
    const doc = await this.repo.findByIdForUser(id, userId);
    if (!doc) throw new NotFoundError('Không tìm thấy báo cáo sự cố');
    return toResponse(doc);
  }

  async listForAdmin(query: AdminListIssuesInput): Promise<{
    items: Record<string, unknown>[];
    meta: { nextCursor: string | null; hasMore: boolean };
  }> {
    const sortBy = query.sortBy === 'severity' ? 'createdAt' : query.sortBy;
    const c = this.parseCursor(query.cursor);
    const docs = await this.repo.list({
      limit: query.limit,
      sortBy,
      sortOrder: query.sortOrder,
      status: query.status,
      cursorCreatedAt: c.createdAt,
      cursorId: c.id,
    });
    return this.buildPage(docs, query.limit);
  }

  private parseCursor(cursor: string | undefined): { createdAt?: Date; id?: string } {
    if (!cursor) return {};
    const decoded = CursorCodec.decode<{ createdAt?: string; id?: string }>(cursor);
    if (!decoded || !decoded.createdAt || !decoded.id || !isObjectIdHex(decoded.id)) {
      throw new ValidationError('Cursor không hợp lệ');
    }
    const d = new Date(decoded.createdAt);
    if (Number.isNaN(d.getTime())) throw new ValidationError('Cursor không hợp lệ');
    return { createdAt: d, id: decoded.id };
  }

  private buildPage(
    docs: IssueReport[],
    limit: number,
  ): { items: Record<string, unknown>[]; meta: { nextCursor: string | null; hasMore: boolean } } {
    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;
    let nextCursor: string | null = null;
    if (hasMore && page.length > 0) {
      const last = page[page.length - 1] as IssueReport;
      nextCursor = CursorCodec.encode({
        createdAt: (last.createdAt as Date).toISOString(),
        id: last.id,
      });
    }
    return { items: page.map(toResponse), meta: { nextCursor, hasMore } };
  }

  async listMine(
    userId: string,
    query: ListIssuesInput,
  ): Promise<{
    items: Record<string, unknown>[];
    meta: { nextCursor: string | null; hasMore: boolean };
  }> {
    const c = this.parseCursor(query.cursor);
    const q: IssueListQuery = {
      userId,
      limit: query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      status: query.status,
      cursorCreatedAt: c.createdAt,
      cursorId: c.id,
    };
    const docs = await this.repo.list(q);
    return this.buildPage(docs, query.limit);
  }
}
