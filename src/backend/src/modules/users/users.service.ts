/** USERS — Service (Template Simple). */
import { Inject, Injectable } from '@nestjs/common';
import {
  USER_REPOSITORY_PORT,
  type UserRepositoryPort,
  type CreateSessionInput,
  type UserSession,
  UserSession as UserSessionEntity,
  type CreateUserInput,
  type User,
  User as UserEntity,
  type UpdateProfileInput,
  normalizeEmail,
  type UserListInput,
} from './users.types';
import { NotFoundError, ConflictError, ValidationError } from '../../shared/domain/errors';
import { UserAccessRevocationService } from './user-access-revocation.service';
import { newObjectIdHex } from '../../shared/domain/utils/object-id.util';
import {
  TRANSACTION_PORT,
  type TransactionPort,
} from '../../shared/application/ports/transaction.port';
import type { ListCursor } from '../../shared/domain/utils/list-cursor';
import { InvalidCursorError, parseListCursor } from '../../shared/domain/pagination/keyset-cursor';
import {
  type CursorMeta,
  createCursorPage,
} from '../../shared/domain/pagination/cursor-paginated.response';

/** Số trang mặc định của danh sách hồ sơ (ADMIN-01). */
const DEFAULT_LIMIT = 15;

/** `sortBy` hợp lệ (hợp đồng §3.4). */
const ALLOWED_SORT_BY = ['createdAt', 'updatedAt', 'name', 'email', 'role', 'status'] as const;

/** Ánh xạ `sortBy` (hợp đồng) → mã sort nội bộ (repository). */
const SORT_BY_TO_INTERNAL: Record<(typeof ALLOWED_SORT_BY)[number], string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  name: 'name',
  email: 'email',
  role: 'role',
  status: 'status',
};

@Injectable()
export class UsersService {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly users: UserRepositoryPort,
    private readonly revocation: UserAccessRevocationService,
    @Inject(TRANSACTION_PORT)
    private readonly tx: TransactionPort,
  ) {}

  /**
   * **OPEN-08 — thu hồi realtime tức thì.** Khi tài khoản bị khoá:
   * 1. Ghi trạng thái `blocked` vào DB.
   * 2. **Đóng mọi socket realtime đang mở** của user (qua event `USER_BLOCKED`).
   * 3. Thu hồi toàn bộ phiên đăng nhập ⇒ access token cũ không dùng được nữa.
   *
   * Vì sao phải thu hồi phiên: access token còn hạn (mặc định 15 phút) thì vẫn
   * gọi được API. `JwtStrategy` chặn theo `user.status`, nhưng token đã cấp vẫn
   * có thể đã lọt tới cache/gateway — thu hồi phiên + đóng socket là lớp phòng
   * thủ bổ sung.
   *
   */
  async blockUser(userId: string): Promise<boolean> {
    const current = await this.users.findById(userId);
    if (!current) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    if (current.isBlocked()) {
      // Đã bị khoá rồi ⇒ không phát lại event (tránh spam thu hồi socket).
      return false;
    }
    const ok = await this.users.setStatus(userId, 'blocked');
    if (!ok) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    // Thu hồi realtime **tức thì** (OPEN-08).
    await this.revocation.revoke(userId, 'blocked');
    await this.users.revokeAllUserSessions(userId);
    return true;
  }

  /**
   * **Bước 3 — Rich Domain Model:** dùng `UserSession.create()` — entity tự tính
   * hạn phiên theo chính sách (`rememberMe` → 30 ngày, ngược lại 7 ngày).
   */
  async createSession(data: {
    user_id: string;
    refresh_token_hash: string;
    device_name?: string;
    ip_address?: string;
    user_agent?: string;
    remember_me?: boolean;
    expires_at: Date;
  }): Promise<UserSession> {
    const entity = UserSessionEntity.create({
      id: newObjectIdHex(),
      userId: data.user_id,
      refreshTokenHash: data.refresh_token_hash,
      deviceName: data.device_name,
      ipAddress: data.ip_address,
      userAgent: data.user_agent,
      rememberMe: data.remember_me === true,
      expiresAt: data.expires_at,
    });
    const input: CreateSessionInput = {
      userId: entity.userId,
      refreshTokenHash: entity.refreshTokenHash,
      deviceName: entity.deviceName,
      ipAddress: entity.ipAddress,
      userAgent: entity.userAgent,
      rememberMe: entity.rememberMe,
      expiresAt: entity.expiresAt,
    };
    return this.users.createSession(input);
  }

  /**
   * **Bước 3 — Rich Domain Model:** dùng `User.create()` để chuẩn hoá email,
   * áp dụng mặc định role/status — handler không tự chuẩn hoá.
   */
  async createUser(data: {
    id: string;
    email: string;
    password_hash: string;
    first_name: string;
    last_name: string;
    role?: 'admin' | 'analyst';
  }): Promise<User> {
    // Entity chuẩn hoá email (lowercase + trim) — nguồn sự thật duy nhất.
    const entity = UserEntity.create({
      id: data.id,
      email: data.email,
      passwordHash: data.password_hash,
      firstName: data.first_name,
      lastName: data.last_name,
      role: data.role,
    });

    const existing = await this.users.findByEmail(entity.email);
    if (existing) {
      throw new ConflictError('Email này đã được sử dụng bởi một tài khoản khác');
    }

    const input: CreateUserInput = {
      email: entity.email,
      passwordHash: entity.passwordHash,
      googleId: entity.googleId,
      authProvider: entity.authProvider,
      firstName: entity.firstName,
      lastName: entity.lastName,
      avatarUrl: entity.avatarUrl,
      role: entity.role,
    };
    return this.users.create(input);
  }

  async revokeAllUserSessions(userId: string): Promise<number> {
    return this.users.revokeAllUserSessions(userId);
  }

  async revokeSessionById(sessionId: string): Promise<boolean> {
    return this.users.revokeSessionById(sessionId);
  }

  async revokeSession(userId: string, sessionId: string): Promise<boolean> {
    return this.users.revokeSession(userId, sessionId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** gọi `user.softDelete()` để entity tự bảo vệ
   * (xoá 2 lần → `ConflictError`; xoá mềm đồng thời chặn đăng nhập).
   * Việc **thu hồi toàn bộ phiên** vẫn ở repository (thao tác hàng loạt trên
   * collection `user_sessions` — không thuộc aggregate `User`).
   *
   * **OPEN-08 — thu hồi realtime tức thì.** Tài khoản bị xoá ⇒ mọi socket
   * realtime đang mở của user phải bị đóng ngay lập tức (không đợi access token
   * hết hạn).
   *
   * **OPEN-09 (Conflict #4) — nguyên tử.** Xoá mềm tài khoản + ghi event thu hồi
   * nằm trong **cùng một transaction**: nếu ghi event thất bại ⇒ rollback xoá mềm
   * ⇒ không rơi vào trạng thái "tài khoản đã xoá nhưng socket cũ vẫn sống".
   * Đóng socket tức thì chỉ chạy **sau khi** transaction commit.
   */
  async softDeleteUser(userId: string): Promise<boolean> {
    const current = await this.users.findById(userId);
    if (!current) {
      throw new NotFoundError('Không tìm thấy tài khoản hoặc tài khoản đã bị xóa');
    }
    current.softDelete();

    // ── Xoá mềm + ghi event thu hồi trong CÙNG một transaction ──────────
    await this.tx.runInTransaction(async () => {
      const ok = await this.users.softDeleteUser(userId);
      if (!ok) {
        throw new NotFoundError('Không tìm thấy tài khoản hoặc tài khoản đã bị xóa');
      }
      // Nghiêm (strict): lỗi ghi outbox ⇒ ném ra ⇒ rollback cả `softDeleteUser`.
      await this.revocation.revokeStrict(userId, 'removed');
    });

    // Chỉ sau khi commit mới đóng socket (OPEN-08).
    await this.revocation.publishImmediateNow(userId, 'removed');
    return true;
  }

  async touchSession(sessionId: string, lastUsedAt: Date): Promise<boolean> {
    return this.users.touchSession(sessionId, lastUsedAt);
  }

  /**
   * **Mở khoá KHÔNG mở lại socket cũ** — socket đã bị đóng ở lúc khoá (OPEN-08).
   * Client phải kết nối lại (handshake sẽ được chấp nhận vì tài khoản đã active).
   *
   */
  async unblockUser(userId: string): Promise<boolean> {
    const current = await this.users.findById(userId);
    if (!current) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    if (!current.isBlocked()) {
      return false;
    }
    const ok = await this.users.setStatus(userId, 'active');
    if (!ok) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    return true;
  }

  /**
   * **Bước 3 — Rich Domain Model:** gọi `user.setNotificationsEnabled()`.
   */
  async updateNotificationPreferences(userId: string, enabled: boolean): Promise<boolean> {
    const current = await this.users.findById(userId);
    if (!current) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    current.setNotificationsEnabled(enabled);
    const ok = await this.users.updateNotificationPreferences(userId, enabled);
    if (!ok) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    return enabled;
  }

  /**
   * **Bước 3 — Rich Domain Model:** gọi `user.updateProfile()` để entity kiểm tra
   * invariant (tên không rỗng / ≤ 50 ký tự, giới thiệu ≤ 500 ký tự).
   * Trách nhiệm còn lại của handler: kiểm tra **duy nhất số điện thoại**
   * (cần truy vấn DB → không thể đặt trong entity).
   */
  async updateProfile(
    userId: string,
    data: {
      first_name?: string;
      last_name?: string;
      avatar_url?: string;
      phone?: string | null;
      bio?: string | null;
    },
  ): Promise<User> {
    const current = await this.users.findById(userId);
    if (!current) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }

    // Số điện thoại phải duy nhất trong hệ thống (nếu được cung cấp).
    if (data.phone !== undefined && data.phone !== null && data.phone !== '') {
      const owner = await this.users.findByPhone(data.phone);
      if (owner && owner.id !== userId) {
        throw new ConflictError('Số điện thoại này đã được sử dụng bởi một tài khoản khác');
      }
    }

    // Entity kiểm tra invariant định dạng/độ dài.
    current.updateProfile({
      firstName: data.first_name,
      lastName: data.last_name,
      avatarUrl: data.avatar_url,
      phone: data.phone,
      bio: data.bio,
    });

    const input: UpdateProfileInput = {
      ...(data.first_name !== undefined ? { firstName: current.firstName } : {}),
      ...(data.last_name !== undefined ? { lastName: current.lastName } : {}),
      ...(data.avatar_url !== undefined ? { avatarUrl: current.avatarUrl } : {}),
      ...(data.phone !== undefined ? { phone: current.phone } : {}),
      ...(data.bio !== undefined ? { bio: current.bio } : {}),
    };
    const updated = await this.users.updateProfile(userId, input);
    if (!updated) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    return updated;
  }

  /**
   * **Bước 3 — Rich Domain Model:** trả entity `UserSession[]`.
   */
  async findActiveSessions(userId: string): Promise<UserSession[]> {
    return this.users.findActiveSessions(userId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** trả entity `User`; chuẩn hoá email do VO
   * `normalizeEmail()` đảm nhiệm (nguồn sự thật duy nhất).
   */
  async findByEmail(email: string, includePassword = false): Promise<User | null> {
    return this.users.findByEmail(normalizeEmail(email), includePassword);
  }

  /**
   * **Bước 3 — Rich Domain Model:** trả entity `User`.
   */
  async findById(id: string): Promise<User | null> {
    return this.users.findById(id);
  }

  /**
   * **Bước 3 — Rich Domain Model:** trả entity `User[]`.
   *
   * **2026-11-18 (P3):** chuyển từ offset pagination (`page`/`limit`/`total`) sang
   * **keyset cursor** + `sortBy`/`sortOrder` để khớp hợp đồng §3.4 (giống
   * `/notifications`, `/issues`, `/admin/issues`).
   */
  async findPaged(opts: UserListInput): Promise<{ items: User[]; meta: CursorMeta }> {
    const limit = Math.min(100, Math.max(1, Number(opts.limit) || DEFAULT_LIMIT));
    const sortOrder = opts.sortOrder === 'asc' ? 'asc' : 'desc';

    // `sortBy` không hợp lệ → VALIDATION_ERROR (không fallback im lặng) — §3.4.
    const rawSortBy = opts.sortBy ?? 'createdAt';
    if (!(ALLOWED_SORT_BY as readonly string[]).includes(rawSortBy)) {
      throw new ValidationError(`sortBy không hợp lệ. Chỉ chấp nhận: ${ALLOWED_SORT_BY.join(', ')}`, {
        allowedValues: ALLOWED_SORT_BY,
      });
    }
    const internalSort = SORT_BY_TO_INTERNAL[rawSortBy as (typeof ALLOWED_SORT_BY)[number]];

    // Mã sort đầy đủ (kèm chiều) là thành phần `s` của con trỏ → con trỏ sinh với
    // `sortBy=A&sortOrder=asc` không dùng được cho `sortBy=A&sortOrder=desc`.
    const sortCode = `${internalSort}_${sortOrder}`;

    let cursor: ListCursor | undefined;
    try {
      cursor = parseListCursor(opts.cursor, sortCode);
    } catch (e: unknown) {
      if (e instanceof InvalidCursorError) {
        throw new ValidationError(e.message);
      }
      throw e;
    }

    const { items, nextCursor, hasMore } = await this.users.findPaged({
      search: opts.search,
      role: opts.role,
      status: opts.status,
      sort: internalSort,
      sortOrder,
      cursor,
      limit,
    });

    return createCursorPage(items, limit, nextCursor, hasMore);
  }

  /**
   * **Bước 3 — Rich Domain Model:** trả entity `UserSession`.
   */
  async findSessionById(sessionId: string): Promise<UserSession | null> {
    return this.users.findSessionById(sessionId);
  }

  /**
   * **Bước 3 — Rich Domain Model:** trả entity `UserSession`.
   */
  async findSessionByTokenHash(refreshTokenHash: string): Promise<UserSession | null> {
    return this.users.findSessionByTokenHash(refreshTokenHash);
  }
}
