/** USERS — Types, entity, port (Template Simple). */
import { RealtimeRevocationEvents } from '../../shared/domain/utils/realtime-events';
import { BaseEntity, type BaseEntityProps } from '../../shared/domain/entities';
import { ConflictError, ForbiddenError, ValidationError } from '../../shared/domain/errors';
import type { ListCursor } from '../../shared/domain/utils/list-cursor';

/**
 * SESSION — Domain value objects cho vòng đời phiên đăng nhập.
 *
 * "Ghi nhớ đăng nhập" (remember me): phiên thường sống 7 ngày, phiên remember-me
 * sống 30 ngày. Hạn thực tế được lưu ở `user_sessions.expires_at` — đây là nguồn
 * sự thật (JWT refresh chỉ là token ngẫu nhiên lưu dạng hash).
 */

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const SESSION_TTL_DAYS = 7;

/** Hạn phiên khi người dùng chọn "ghi nhớ đăng nhập" — 30 ngày. */
export const REMEMBER_ME_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const REMEMBER_ME_SESSION_TTL_DAYS = 30;

export function sessionExpiry(from: Date = new Date(), rememberMe = false): Date {
  const ttl = rememberMe ? REMEMBER_ME_SESSION_TTL_MS : SESSION_TTL_MS;
  return new Date(from.getTime() + ttl);
}

export function isSessionExpired(expiresAt: Date, now: Date = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export const USER_ROLES = ['admin', 'analyst'] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'blocked'] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export function isUserBlocked(status: string | null | undefined): boolean {
  return status === 'blocked';
}

export function isUserDeleted(deletedAt: Date | null | undefined): boolean {
  return deletedAt !== null && deletedAt !== undefined;
}

export function canUserLogin(status: string | null | undefined, deletedAt: Date | null | undefined): boolean {
  return !isUserBlocked(status) && !isUserDeleted(deletedAt);
}

export function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

/**
 * USER — Danh mục domain event của module `users`.
 *
 * Hai nhóm tên sự kiện:
 *
 * 1. **Domain event của entity** (`user.created`, `user.blocked`, …) — dùng
 *    ký hiệu `dot.case` vì chúng gắn với hành vi của aggregate `User`.
 * 2. **Event outbox** (`USER_BLOCKED`, `USER_REMOVED`, …) — dùng `UPPER_SNAKE`
 *    như các event outbox khác của hệ thống (`WORKSPACE_DELETED`,
 *    `PROJECT_DELETED`, `DATASET_INGESTED`). Đây là tên mà
 *    `EventDispatcherService` và `DomainEventHandlerRegistry` khớp theo.
 *
 * OPEN-08 — `USER_BLOCKED` / `USER_REMOVED` là hai sự kiện **thu hồi
 * realtime**: tài khoản bị khoá hoặc bị xoá ⇒ mọi socket đang mở của user đó
 * phải bị đóng **tức thì**, không đợi access token hết hạn.
 *
 * Hằng tên được re-export từ `shared/domain/utils/realtime-events.ts` để
 * `shared/infrastructure/events` khớp tên mà không import ngược vào
 * `modules/` (quy tắc CA5).
 */
export const USER_EVENTS = {
  CREATED: 'user.created',
  BLOCKED: 'user.blocked',
  UNBLOCKED: 'user.unblocked',
  /** Tài khoản bị xoá mềm — thu hồi realtime (OPEN-08). */
  REMOVED: 'user.removed',
} as const;

export type UserEventName = (typeof USER_EVENTS)[keyof typeof USER_EVENTS];

/**
 * Tên event **outbox** (ghi vào collection `outbox_event`).
 *
 * Dùng để module khác (realtime) đăng ký handler theo tên mà không phải
 * import sâu vào module `users` (quy tắc CA8 — cross-module import qua
 * public contract).
 */
export const USER_OUTBOX_EVENTS = {
  /** Tài khoản bị khoá → đóng socket ngay. */
  BLOCKED: RealtimeRevocationEvents.USER_BLOCKED,
  /** Tài khoản bị xoá mềm → đóng socket ngay. */
  REMOVED: RealtimeRevocationEvents.USER_REMOVED,
} as const;

export type UserOutboxEventName = (typeof USER_OUTBOX_EVENTS)[keyof typeof USER_OUTBOX_EVENTS];

/**
 * USER SESSION — Aggregate root.
 *
 * **Vì sao cần entity thay vì `UserSessionRecord` (interface trần)?**
 * Trước Bước 3, vòng đời phiên nằm rải rác:
 *   - `session-policy.vo.ts`: hạn 7 ngày (thường) / 30 ngày (ghi nhớ đăng nhập).
 *   - `revoke-session.handler.ts` / `revoke-all-user-sessions.handler.ts`:
 *     thu hồi phiên.
 *   - `touch-session.handler.ts`: đánh dấu phiên vừa dùng.
 *   - Repository: lọc `is_revoked: false, expires_at > now` khi tìm phiên hoạt động.
 *
 * Rủi ro: logic "phiên còn hiệu lực" bị viết lại ở nhiều nơi với điều kiện
 * khác nhau → dễ lệch hành vi. Entity gom vào **một chỗ** (Phần 5 §3.3).
 *
 * **Quy tắc bất di bất dịch:**
 *   1. State riêng tư + getter công khai — không có setter tự do.
 *   2. `static create()` (tạo mới) và `static reconstitute()` (dựng lại từ DB).
 *   3. Invariant kiểm tra trong entity, ném `DomainError` — **không** ném
 *      `HttpException` (Bước 2) và **không** ném `Error` trần.
 */

/** Props đầy đủ của aggregate user session. */
export interface UserSessionProps extends BaseEntityProps {
  userId: string;
  refreshTokenHash: string;
  deviceName: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  isRevoked: boolean;
  /** Cờ "ghi nhớ đăng nhập" — phiên sống lâu hơn (30 ngày thay vì 7). */
  rememberMe: boolean;
  /** Lần cuối phiên được dùng (refresh token). */
  lastUsedAt: Date | null;
  expiresAt: Date;
}

/**
 * Aggregate root `UserSession`.
 *
 * Đặc tính:
 *   - **Hạn phiên theo chính sách** — `rememberMe` quyết định 7 hay 30 ngày.
 *   - **`isActive()`** — nguồn sự thật duy nhất cho "phiên còn dùng được".
 *   - **Thu hồi là hành vi của entity** — `revoke()` chặn thu hồi 2 lần.
 */
export class UserSession extends BaseEntity<UserSessionProps> {
  private constructor(props: UserSessionProps) {
    super(props);
  }

  // ── Getters ──────────────────────────────────────────────────────────────

  get userId(): string {
    return this.props.userId;
  }

  get refreshTokenHash(): string {
    return this.props.refreshTokenHash;
  }

  get deviceName(): string | null {
    return this.props.deviceName;
  }

  get ipAddress(): string | null {
    return this.props.ipAddress;
  }

  get userAgent(): string | null {
    return this.props.userAgent;
  }

  get isRevoked(): boolean {
    return this.props.isRevoked;
  }

  get rememberMe(): boolean {
    return this.props.rememberMe;
  }

  get lastUsedAt(): Date | null {
    return this.props.lastUsedAt;
  }

  get expiresAt(): Date {
    return this.props.expiresAt;
  }

  // ── Factory ──────────────────────────────────────────────────────────────

  /**
   * Tạo phiên đăng nhập mới.
   *
   * Nếu không truyền `expiresAt`, hạn được tính theo chính sách
   * (`rememberMe` → 30 ngày, ngược lại 7 ngày).
   */
  static create(props: {
    id: string;
    userId: string;
    refreshTokenHash: string;
    deviceName?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    rememberMe?: boolean;
    expiresAt?: Date;
    now?: Date;
  }): UserSession {
    const now = props.now ?? new Date();
    const rememberMe = props.rememberMe === true;
    return new UserSession({
      id: props.id,
      userId: props.userId,
      refreshTokenHash: props.refreshTokenHash,
      deviceName: props.deviceName ?? null,
      ipAddress: props.ipAddress ?? null,
      userAgent: props.userAgent ?? null,
      isRevoked: false,
      rememberMe,
      lastUsedAt: now,
      expiresAt: props.expiresAt ?? sessionExpiry(now, rememberMe),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      version: 1,
    });
  }

  /**
   * Dựng lại phiên từ dữ liệu đã lưu — **không** phát event.
   */
  static reconstitute(props: UserSessionProps): UserSession {
    return new UserSession({ ...props });
  }

  // ── Truy vấn ─────────────────────────────────────────────────────────────

  /** Phiên còn hiệu lực (chưa thu hồi, chưa hết hạn). */
  isActive(now: Date = new Date()): boolean {
    return !this.props.isRevoked && !isSessionExpired(this.props.expiresAt, now);
  }

  /** Phiên đã hết hạn. */
  isExpired(now: Date = new Date()): boolean {
    return isSessionExpired(this.props.expiresAt, now);
  }

  // ── Hành vi ──────────────────────────────────────────────────────────────

  /**
   * Đánh dấu phiên vừa được dùng (refresh token).
   */
  touch(at: Date = new Date()): void {
    this.props.lastUsedAt = at;
    this.props.updatedAt = at;
  }

  /**
   * Thu hồi phiên.
   *
   * Invariant: thu hồi phiên đã thu hồi → `ConflictError`.
   */
  revoke(): void {
    if (this.props.isRevoked) {
      throw new ConflictError('Phiên đăng nhập đã bị thu hồi');
    }
    this.props.isRevoked = true;
    this.props.updatedAt = new Date();
  }

  /**
   * Kiểm tra phiên dùng được — ném lỗi nếu không.
   *
   * Invariant:
   *   - Đã thu hồi → `ForbiddenError`.
   *   - Hết hạn → `ForbiddenError`.
   */
  assertUsable(now: Date = new Date()): void {
    if (this.props.isRevoked) {
      throw new ForbiddenError('Phiên đăng nhập đã bị thu hồi');
    }
    if (isSessionExpired(this.props.expiresAt, now)) {
      throw new ForbiddenError('Phiên đăng nhập đã hết hạn');
    }
  }

  /** Bản chụp props — dùng cho mapper chuyển entity → persistence. */
  toProps(): UserSessionProps {
    return { ...this.props };
  }
}

/**
 * USER — Aggregate root.
 *
 * **Vì sao cần entity thay vì `UserRecord` (interface trần)?**
 * Trước Bước 3, các invariant của user nằm rải rác ở handler:
 *   - `update-profile.handler.ts`: số điện thoại phải duy nhất, tên ≤ 50 ký tự,
 *     giới thiệu ≤ 500 ký tự.
 *   - `create-user.handler.ts`: email phải chuẩn hoá (lowercase/trim) và duy nhất.
 *   - `soft-delete-user.handler.ts`: xoá mềm phải thu hồi toàn bộ phiên.
 *   - `user-role.vo.ts`: chỉ `active` + chưa xoá mới đăng nhập được.
 *
 * Rủi ro: thêm use-case mới → dễ quên một trong các quy tắc trên.
 * Entity gom hết vào **một chỗ**, tự bảo vệ (Phần 5 §3.3).
 *
 * **Quy tắc bất di bất dịch:**
 *   1. State riêng tư + getter công khai — không có setter tự do.
 *   2. `static create()` (tạo mới) và `static reconstitute()` (dựng lại từ DB).
 *   3. Invariant kiểm tra trong entity, ném `DomainError` — **không** ném
 *      `HttpException` (Bước 2) và **không** ném `Error` trần.
 */

/** Nguồn đăng nhập — `local` (email + mật khẩu) hoặc `google` (AUTH-03). */
export type AuthProvider = 'local' | 'google';

/** Giới hạn độ dài trường hồ sơ (khớp `UserSchema`). */
export const MAX_NAME_LENGTH = 50;
export const MAX_BIO_LENGTH = 500;

/** Props đầy đủ của aggregate user. */
export interface UserProps extends BaseEntityProps {
  email: string;
  /** Hash mật khẩu — **không** bao giờ lộ ra response. */
  passwordHash: string | null;
  /** Định danh tài khoản Google (claim `sub` của id_token). */
  googleId: string | null;
  authProvider: AuthProvider;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  /** Số điện thoại (E.164-ish) — duy nhất nếu có. */
  phone: string | null;
  /** Giới thiệu ngắn, tối đa 500 ký tự. */
  bio: string | null;
  role: UserRole;
  notificationsEnabled: boolean;
  status: UserStatus;
}

/**
 * Aggregate root `User`.
 *
 * Đặc tính:
 *   - **Email chuẩn hoá** — luôn lowercase + trim (so sánh duy nhất).
 *   - **Chỉ `active` + chưa xoá mới đăng nhập được** — `canLogin()`.
 *   - **Khoá/mở khoá** — `block()` / `unblock()` phát domain event.
 */
export class User extends BaseEntity<UserProps> {
  private constructor(props: UserProps) {
    super(props);
  }

  // ── Getters ──────────────────────────────────────────────────────────────

  get email(): string {
    return this.props.email;
  }

  get passwordHash(): string | null {
    return this.props.passwordHash;
  }

  get googleId(): string | null {
    return this.props.googleId;
  }

  get authProvider(): AuthProvider {
    return this.props.authProvider;
  }

  get firstName(): string {
    return this.props.firstName;
  }

  get lastName(): string {
    return this.props.lastName;
  }

  get avatarUrl(): string | null {
    return this.props.avatarUrl;
  }

  get phone(): string | null {
    return this.props.phone;
  }

  get bio(): string | null {
    return this.props.bio;
  }

  get role(): UserRole {
    return this.props.role;
  }

  get notificationsEnabled(): boolean {
    return this.props.notificationsEnabled;
  }

  get status(): UserStatus {
    return this.props.status;
  }

  // ── Factory ──────────────────────────────────────────────────────────────

  /**
   * Tạo tài khoản mới — email được chuẩn hoá, mặc định `analyst` + `active`.
   *
   * Phát domain event `user.created`.
   */
  static create(props: {
    id: string;
    email: string;
    passwordHash?: string | null;
    googleId?: string | null;
    authProvider?: AuthProvider;
    firstName: string;
    lastName: string;
    avatarUrl?: string | null;
    role?: UserRole;
    now?: Date;
  }): User {
    const now = props.now ?? new Date();
    const user = new User({
      id: props.id,
      email: normalizeEmail(props.email),
      passwordHash: props.passwordHash ?? null,
      googleId: props.googleId ?? null,
      authProvider: props.authProvider ?? (props.googleId ? 'google' : 'local'),
      firstName: props.firstName.trim(),
      lastName: props.lastName.trim(),
      avatarUrl: props.avatarUrl ?? null,
      phone: null,
      bio: null,
      role: props.role ?? 'analyst',
      notificationsEnabled: true,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      version: 1,
    });
    user.addDomainEvent({
      eventType: USER_EVENTS.CREATED,
      aggregateId: props.id,
      payload: { email: user.props.email, role: user.props.role },
      occurredAt: now,
    });
    return user;
  }

  /**
   * Dựng lại user từ dữ liệu đã lưu — **không** phát event.
   */
  static reconstitute(props: UserProps): User {
    return new User({ ...props });
  }

  // ── Truy vấn ─────────────────────────────────────────────────────────────

  /** Tài khoản có thể đăng nhập không (chưa bị khoá, chưa bị xoá). */
  canLogin(): boolean {
    return canUserLogin(this.props.status, this.props.deletedAt);
  }

  isAdmin(): boolean {
    return this.props.role === 'admin';
  }

  isBlocked(): boolean {
    return isUserBlocked(this.props.status);
  }

  /** Tài khoản đã bị xoá mềm hay chưa. */
  override isDeleted(): boolean {
    return isUserDeleted(this.props.deletedAt);
  }

  /** Tài khoản dùng Google đăng nhập (không có mật khẩu). */
  isGoogleAccount(): boolean {
    return this.props.authProvider === 'google';
  }

  // ── Hành vi ──────────────────────────────────────────────────────────────

  /**
   * Kiểm tra tài khoản đủ điều kiện đăng nhập — ném lỗi nếu không.
   *
   * Invariant:
   *   - Bị khoá → `ForbiddenError`.
   *   - Đã xoá mềm → `ForbiddenError`.
   */
  assertCanLogin(): void {
    if (this.isDeleted()) {
      throw new ForbiddenError('Tài khoản không tồn tại hoặc đã bị xoá');
    }
    if (this.isBlocked()) {
      throw new ForbiddenError('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.');
    }
  }

  /**
   * Cập nhật hồ sơ cá nhân.
   *
   * Invariant:
   *   - Tên không rỗng, ≤ 50 ký tự → `ValidationError`.
   *   - Giới thiệu ≤ 500 ký tự → `ValidationError`.
   *   - Số điện thoại phải duy nhất — **kiểm tra ở tầng application** (cần
   *     truy vấn DB) → entity nhận `phoneOwnerId` để so sánh.
   */
  updateProfile(patch: {
    firstName?: string;
    lastName?: string;
    avatarUrl?: string | null;
    phone?: string | null;
    bio?: string | null;
  }): void {
    if (patch.firstName !== undefined) {
      const trimmed = patch.firstName.trim();
      if (trimmed.length === 0) {
        throw new ValidationError('Tên không được để trống');
      }
      if (trimmed.length > MAX_NAME_LENGTH) {
        throw new ValidationError(`Tên không được vượt quá ${MAX_NAME_LENGTH} ký tự`);
      }
      this.props.firstName = trimmed;
    }
    if (patch.lastName !== undefined) {
      const trimmed = patch.lastName.trim();
      if (trimmed.length === 0) {
        throw new ValidationError('Họ không được để trống');
      }
      if (trimmed.length > MAX_NAME_LENGTH) {
        throw new ValidationError(`Họ không được vượt quá ${MAX_NAME_LENGTH} ký tự`);
      }
      this.props.lastName = trimmed;
    }
    if (patch.avatarUrl !== undefined) {
      this.props.avatarUrl = patch.avatarUrl === '' ? null : patch.avatarUrl;
    }
    if (patch.phone !== undefined) {
      const phone = patch.phone === '' ? null : patch.phone?.trim() ?? null;
      if (phone !== null && phone.length === 0) {
        throw new ValidationError('Số điện thoại không hợp lệ');
      }
      this.props.phone = phone;
    }
    if (patch.bio !== undefined) {
      const bio = patch.bio === '' ? null : patch.bio;
      if (bio !== null && bio.length > MAX_BIO_LENGTH) {
        throw new ValidationError(`Giới thiệu không được vượt quá ${MAX_BIO_LENGTH} ký tự`);
      }
      this.props.bio = bio;
    }
    this.props.updatedAt = new Date();
  }

  /**
   * Đổi email — email mới phải chuẩn hoá và khác email cũ.
   *
   * Invariant:
   *   - Email rỗng → `ValidationError`.
   *   - Email không đổi → `ConflictError`.
   */
  changeEmail(email: string): void {
    const normalized = normalizeEmail(email);
    if (normalized.length === 0) {
      throw new ValidationError('Email không được để trống');
    }
    if (normalized === this.props.email) {
      throw new ConflictError('Email mới phải khác email hiện tại');
    }
    this.props.email = normalized;
    this.props.updatedAt = new Date();
  }

  /** Đặt lại mật khẩu (hash do tầng application cung cấp). */
  setPasswordHash(passwordHash: string): void {
    if (passwordHash.trim().length === 0) {
      throw new ValidationError('Mật khẩu không được để trống');
    }
    this.props.passwordHash = passwordHash;
    this.props.updatedAt = new Date();
  }

  /**
   * Gắn định danh Google — tài khoản đăng nhập bằng Google không có mật khẩu.
   */
  linkGoogleId(googleId: string): void {
    const gid = googleId.trim();
    if (gid.length === 0) {
      throw new ValidationError('Định danh Google không được để trống');
    }
    this.props.googleId = gid;
    this.props.authProvider = 'google';
    this.props.updatedAt = new Date();
  }

  /** Bật/tắt thông báo. */
  setNotificationsEnabled(enabled: boolean): void {
    this.props.notificationsEnabled = enabled;
    this.props.updatedAt = new Date();
  }

  /**
   * Khoá tài khoản — chặn đăng nhập.
   *
   * Invariant: khoá tài khoản đã bị khoá → `ConflictError`.
   *
   * Phát domain event `user.blocked`.
   */
  block(): void {
    if (this.isBlocked()) {
      throw new ConflictError('Tài khoản đã bị khóa');
    }
    this.props.status = 'blocked';
    this.props.updatedAt = new Date();
    this.addDomainEvent({
      eventType: USER_EVENTS.BLOCKED,
      aggregateId: this.props.id,
      payload: { email: this.props.email },
      occurredAt: this.props.updatedAt,
    });
  }

  /**
   * Mở khoá tài khoản.
   *
   * Phát domain event `user.unblocked`.
   */
  unblock(): void {
    if (!this.isBlocked()) {
      throw new ConflictError('Tài khoản không bị khóa');
    }
    this.props.status = 'active';
    this.props.updatedAt = new Date();
    this.addDomainEvent({
      eventType: USER_EVENTS.UNBLOCKED,
      aggregateId: this.props.id,
      payload: { email: this.props.email },
      occurredAt: this.props.updatedAt,
    });
  }

  /**
   * Xoá mềm tài khoản.
   *
   * Invariant: xoá tài khoản đã xoá → `ConflictError`.
   */
  softDelete(): void {
    if (this.isDeleted()) {
      throw new ConflictError('Tài khoản đã bị xoá');
    }
    this.props.deletedAt = new Date();
    this.props.status = 'blocked';
    this.props.updatedAt = new Date();
  }

  /** Bản chụp props — dùng cho mapper chuyển entity → persistence. */
  toProps(): UserProps {
    return { ...this.props };
  }
}

/**
 * USER — Domain repository port (chuẩn hexagonal như dự án mẫu).
 * Application chỉ phụ thuộc port này, không import persistence/schema.
 * Mọi id là string (hex ObjectId), không dùng ObjectId ở tầng domain/application.
 *
 * **Bước 3 — Rich Domain Model:** port trả **entity** `User` / `UserSession`
 * (không phải record trần) → handler có thể gọi hành vi của entity để kiểm tra
 * invariant trước khi ghi.
 */

export const USER_REPOSITORY_PORT = Symbol('UserRepositoryPort');

/**
 * Các kiểu sắp xếp được hỗ trợ cho danh sách hồ sơ (ADMIN-01).
 *
 * Hợp đồng §3.4 quy định `sortBy` ∈ {createdAt, updatedAt, name, email, role, status}.
 * Biểu diễn nội bộ dùng mã snake_case để khớp với tên trường trong collection.
 */
export const USER_SORT_OPTIONS = [
  'created_at',
  'updated_at',
  'name',
  'email',
  'role',
  'status',
] as const;

export type UserSort = (typeof USER_SORT_OPTIONS)[number] | string;

/** Chiều sắp xếp. */
export type UserSortOrder = 'asc' | 'desc';

/** Bộ lọc + phân trang keyset cho danh sách hồ sơ. */
export interface UserListQuery {
  search?: string;
  role?: string;
  status?: string;
  sort?: UserSort;
  sortOrder?: UserSortOrder;
  /** Con trỏ keyset đã giải mã — `undefined` khi lấy trang đầu tiên. */
  cursor?: ListCursor;
  limit?: number;
}

/**
 * Input của use-case list hồ sơ (tầng application → HTTP).
 * `cursor` ở đây là chuỗi opaque do client gửi lên, chưa giải mã.
 */
export interface UserListInput {
  search?: string;
  role?: string;
  status?: string;
  sortBy?: string;
  sortOrder?: UserSortOrder;
  cursor?: string;
  limit?: number;
}

/** Dữ liệu tạo tài khoản mới — repository map sang document (id do DB sinh). */
export interface CreateUserInput {
  email: string;
  passwordHash: string | null;
  googleId: string | null;
  authProvider: 'local' | 'google';
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  role: 'admin' | 'analyst';
}

/** Tạo tài khoản từ hồ sơ Google — không có mật khẩu (`password_hash` để trống). */
export interface CreateUserWithGoogleInput {
  email: string;
  googleId: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
}

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  phone?: string | null;
  bio?: string | null;
}

/** Dữ liệu tạo phiên đăng nhập (id do DB sinh). */
export interface CreateSessionInput {
  userId: string;
  refreshTokenHash: string;
  deviceName?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  /** Phiên "ghi nhớ đăng nhập" — hạn 30 ngày thay vì 7 ngày. */
  rememberMe?: boolean;
  expiresAt: Date;
}

/** Trạng thái bí mật đặt lại mật khẩu (OTP). */
export interface PasswordResetState {
  tokenHash: string | null;
  expiresAt: Date | null;
  attempts: number;
  sentCount: number;
  windowStart: Date | null;
}

/** User + trạng thái reset mật khẩu (khi cần đọc `password_reset_*`). */
export type UserWithResetSecret = User & PasswordResetState;

export interface UserRepositoryPort {
  findByEmail(email: string, includePassword?: boolean): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  /** Tìm tài khoản theo định danh Google (`sub` của id_token) — dùng cho AUTH-03. */
  findByGoogleId(googleId: string): Promise<User | null>;
  /** Tìm user theo số điện thoại (kiểm tra duy nhất — G1). */
  findByPhone(phone: string): Promise<User | null>;
  /** Lấy nhiều user theo id (populate tên/email thành viên — E6). */
  findByIds(ids: string[]): Promise<User[]>;
  findByIdWithResetSecret(id: string): Promise<UserWithResetSecret | null>;
  findByEmailWithResetSecret(email: string): Promise<UserWithResetSecret | null>;
  setPasswordResetOtp(email: string, tokenHash: string, expiresAt: Date, sentCount: number, windowStart: Date | null): Promise<boolean>;
  incrementResetAttempts(email: string): Promise<number>;
  clearPasswordReset(email: string): Promise<boolean>;
  setPasswordHash(userId: string, passwordHash: string): Promise<boolean>;
  /**
   * Danh sách hồ sơ theo **keyset cursor** (ADMIN-01).
   *
   * Không dùng `countDocuments` — `hasMore` suy ra bằng cách lấy `limit + 1` bản ghi.
   */
  findPaged(opts: UserListQuery): Promise<{ items: User[]; nextCursor: string | null; hasMore: boolean }>;

  create(data: CreateUserInput): Promise<User>;
  /** Tạo tài khoản từ hồ sơ Google (không mật khẩu) — AUTH-03. */
  createWithGoogle(data: CreateUserWithGoogleInput): Promise<User>;
  /**
   * Gắn `google_id` vào một tài khoản đã có (liên kết tự động theo email
   * đã được Google xác minh — AUTH-03).
   *
   * @returns tài khoản sau khi gắn, hoặc `null` nếu không tìm thấy /
   *          `google_id` đã bị một tài khoản khác chiếm.
   */
  linkGoogleId(userId: string, googleId: string): Promise<User | null>;
  updateProfile(userId: string, data: UpdateProfileInput): Promise<User | null>;
  updateNotificationPreferences(userId: string, enabled: boolean): Promise<boolean>;
  /**
   * OPEN-08 — Đổi trạng thái tài khoản (`active` ⇄ `blocked`).
   *
   * Việc khoá tài khoản phải kèm thu hồi realtime (đóng socket ngay) —
   * xem `UserAccessRevocationService`.
   */
  setStatus(userId: string, status: 'active' | 'blocked'): Promise<boolean>;
  softDeleteUser(userId: string): Promise<boolean>;

  createSession(data: CreateSessionInput): Promise<UserSession>;
  findSessionByTokenHashIncludingRevoked(refreshTokenHash: string): Promise<UserSession | null>;
  findActiveSessions(userId: string): Promise<UserSession[]>;
  findSessionByTokenHash(refreshTokenHash: string): Promise<UserSession | null>;
  findSessionById(sessionId: string): Promise<UserSession | null>;
  /** Cập nhật `last_used_at` khi phiên được dùng (refresh token). */
  touchSession(sessionId: string, lastUsedAt: Date): Promise<boolean>;
  revokeSession(userId: string, sessionId: string): Promise<boolean>;
  revokeSessionById(sessionId: string): Promise<boolean>;
  revokeAllUserSessions(userId: string): Promise<number>;
}
