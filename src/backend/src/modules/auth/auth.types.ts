/** AUTH — Types, entity, port (Template Simple). */
/**
 * AUTH — Domain value objects: chính sách hạn token & trạng thái tài khoản.
 *
 * Lưu ý về "ghi nhớ đăng nhập" (remember me):
 * - Refresh token ở hệ thống này KHÔNG phải JWT — nó là chuỗi ngẫu nhiên lưu dạng
 *   hash trong `user_sessions.refresh_token_hash`.
 * - Vì vậy hạn thực tế của phiên nằm ở `user_sessions.expires_at` — đây là nguồn
 *   sự thật, không phải `exp` của JWT.
 * - Access token vẫn dùng hạn ngắn (`JWT_ACCESS_EXPIRATION`), độc lập remember-me.
 */

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Hạn phiên khi người dùng chọn "ghi nhớ đăng nhập" — 30 ngày. */
export const REMEMBER_ME_REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const REFRESH_TOKEN_BYTES = 40;

export const DEFAULT_SALT_ROUNDS = 12;

/**
 * Tính thời điểm hết hạn của phiên.
 * @param rememberMe true → phiên 30 ngày, false → phiên 7 ngày.
 */
export function refreshTokenExpiry(from: Date = new Date(), rememberMe = false): Date {
  const ttl = rememberMe ? REMEMBER_ME_REFRESH_TOKEN_TTL_MS : REFRESH_TOKEN_TTL_MS;
  return new Date(from.getTime() + ttl);
}

export function isAccountLocked(status: string | null | undefined): boolean {
  return status === 'blocked';
}

export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_MAX_LENGTH = 100;

export function isPasswordLengthValid(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}

export const AUTH_EVENTS = {
  LOGGED_IN: 'auth.logged_in',
  LOGGED_OUT: 'auth.logged_out',
  REFRESHED: 'auth.refreshed',
  PASSWORD_RESET_REQUESTED: 'auth.password_reset_requested',
} as const;

export type AuthEventName = (typeof AUTH_EVENTS)[keyof typeof AUTH_EVENTS];

export interface AuthEventPayload {
  userId: string;
  sessionId?: string;
  occurredAt: Date;
}

/**
 * AUTH — Domain ports (hexagonal chuẩn).
 * Application chỉ phụ thuộc ports, không import schema/jwt trực tiếp.
 * - AuthSessionPort: quản lý phiên đăng nhập (secondary/driven port).
 * - AuthUserLookupPort: tra cứu + tạo user cho login/register/refresh (do Users module cung cấp).
 * - PasswordHasherPort + AuthTokenIssuerPort: capability ports để test/fake dễ dàng.
 */

export interface AuthSessionRecord {
  id: string;
  userId: string;
  refreshTokenHash: string;
  deviceName?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  isRevoked: boolean;
  /** Cờ "ghi nhớ đăng nhập" — phiên sống 30 ngày thay vì 7 ngày. */
  rememberMe: boolean;
  /** Lần cuối phiên được dùng (refresh). */
  lastUsedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface AuthUserLookup {
  id: string;
  email: string;
  role: 'admin' | 'analyst';
  status: 'active' | 'blocked';
  passwordHash?: string | null;
  /** Định danh tài khoản Google (claim `sub` của id_token) — null nếu đăng ký bằng mật khẩu. */
  googleId?: string | null;
  deletedAt: Date | null;
}

export interface AuthPasswordResetState {
  tokenHash: string | null;
  expiresAt: Date | null;
  attempts: number;
  sentCount: number;
  windowStart: Date | null;
}

export interface AuthUserCreateInput {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  role?: 'admin' | 'analyst';
}

/**
 * Tạo tài khoản từ hồ sơ Google — không có mật khẩu (`passwordHash` rỗng).
 *
 * Ràng buộc nghiệp vụ: `email` phải được Google xác minh (`email_verified === true`)
 * trước khi gọi hàm này — kiểm tra ở tầng application (LoginWithGoogleHandler).
 */
export interface AuthUserCreateWithGoogleInput {
  email: string;
  googleId: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
}

export const AUTH_SESSION_PORT = Symbol('AuthSessionPort');

export interface AuthSessionPort {
  createSession(data: {
    userId: string;
    refreshTokenHash: string;
    deviceName?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    /** Phiên "ghi nhớ đăng nhập" — hạn 30 ngày. */
    rememberMe?: boolean;
    expiresAt: Date;
  }): Promise<AuthSessionRecord>;
  findSessionByTokenHash(refreshTokenHash: string): Promise<AuthSessionRecord | null>;
  findSessionByTokenHashIncludingRevoked(refreshTokenHash: string): Promise<AuthSessionRecord | null>;
  findActiveSessions(userId: string): Promise<AuthSessionRecord[]>;
  /** Tra cứu 1 phiên theo id (dùng cho `GET /auth/sessions/:id`, chống IDOR). */
  findSessionById(sessionId: string): Promise<AuthSessionRecord | null>;
  /** Đánh dấu phiên vừa được dùng (cập nhật `last_used_at`). */
  touchSession(sessionId: string, lastUsedAt: Date): Promise<boolean>;
  revokeSession(userId: string, sessionId: string): Promise<boolean>;
  revokeSessionById(sessionId: string): Promise<boolean>;
  revokeAllUserSessions(userId: string): Promise<number>;
}

export const AUTH_USER_LOOKUP_PORT = Symbol('AuthUserLookupPort');

export interface AuthUserLookupPort {
  findByEmail(email: string, includePassword?: boolean): Promise<AuthUserLookup | null>;
  findById(id: string): Promise<AuthUserLookup | null>;
  /** Tìm tài khoản theo định danh Google (`sub` của id_token). */
  findByGoogleId(googleId: string): Promise<AuthUserLookup | null>;
  findByEmailWithResetSecret(email: string): Promise<(AuthUserLookup & AuthPasswordResetState) | null>;
  findByIdWithResetSecret(id: string): Promise<(AuthUserLookup & AuthPasswordResetState) | null>;
  setPasswordResetOtp(email: string, tokenHash: string, expiresAt: Date, sentCount: number, windowStart: Date | null): Promise<boolean>;
  incrementResetAttempts(email: string): Promise<number>;
  clearPasswordReset(email: string): Promise<boolean>;
  setPasswordHash(userId: string, passwordHash: string): Promise<boolean>;
  create(data: AuthUserCreateInput): Promise<AuthUserLookup>;
  /** Tạo tài khoản từ hồ sơ Google (không mật khẩu). */
  createWithGoogle(data: AuthUserCreateWithGoogleInput): Promise<AuthUserLookup>;
  /**
   * Gắn `google_id` vào tài khoản đã có — liên kết tự động theo email đã
   * được Google xác minh (AUTH-03).
   *
   * @returns tài khoản sau khi gắn, hoặc `null` nếu không tìm thấy /
   *          `google_id` đã bị tài khoản khác chiếm.
   */
  linkGoogleId(userId: string, googleId: string): Promise<AuthUserLookup | null>;
}

export const PASSWORD_HASHER_PORT = Symbol('PasswordHasherPort');

export interface PasswordHasherPort {
  hash(plain: string): Promise<string>;
  compare(plain: string, hash: string): Promise<boolean>;
}

export const AUTH_TOKEN_ISSUER_PORT = Symbol('AuthTokenIssuerPort');

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: string;
  sessionId?: string;
}

export interface AuthTokenIssuerPort {
  sign(payload: AuthTokenPayload): string;
  verify(token: string): AuthTokenPayload;
}

/**
 * Policy hạn phiên đăng nhập — đọc từ biến môi trường (infrastructure adapter).
 *
 * Lý do tách port: tầng `application` không được chạm `process.env`/ConfigService
 * trực tiếp (nguyên tắc Dependency Rule — xem test/clean-architecture.spec.ts).
 */
export const AUTH_SESSION_POLICY_PORT = Symbol('AuthSessionPolicyPort');

export interface AuthSessionPolicyPort {
  /** Hạn phiên (mili giây) cho từng trường hợp: thường (7 ngày) hoặc "ghi nhớ đăng nhập" (30 ngày). */
  refreshTtlMs(rememberMe: boolean): number;
}

/**
 * AUTH — Driving port cho đăng nhập Google (OAuth 2.0 Authorization Code).
 *
 * Tầng `application` chỉ biết port này, không biết endpoint/token của Google.
 * Adapter thật (`GoogleOAuthAdapter`) nằm ở `infrastructure/security/`.
 */

export const GOOGLE_OAUTH_PORT = Symbol('GoogleOAuthPort');

/** Hồ sơ Google rút gọn từ `id_token` (claims) hoặc `userinfo` endpoint. */
export interface GoogleProfile {
  /** `sub` — định danh ổn định của tài khoản Google. */
  googleId: string;
  email: string;
  /** Google chỉ xác minh email khi claim này là `true`. */
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
}

export interface GoogleOAuthPort {
  /** Có cấu hình OAuth đủ dùng hay không (thiếu credential → `DEPENDENCY_UNAVAILABLE`). */
  isConfigured(): boolean;
  /**
   * Dựng URL chuyển hướng tới trang xác thực Google.
   * @param state nonce chống CSRF — sẽ được kiểm tra lại ở `exchangeCode`.
   */
  buildAuthorizationUrl(state: string): string;
  /**
   * Đổi `code` lấy access token + hồ sơ người dùng.
   * Ném lỗi nếu code không hợp lệ, hết hạn, hoặc Google không trả `email_verified`.
   */
  exchangeCode(code: string, state: string, expectedState: string): Promise<GoogleProfile>;
}

/**
 * AUTH — Kiểu dữ liệu tầng application (input/output contract).
 *
 * Tách ra khỏi service gốc khi áp dụng §3.10 Command/Query pattern.
 * Không import HTTP, không import infrastructure.
 */

/**
 * Đầu vào đăng ký tài khoản.
 *
 * OPEN-01 — **không có trường `role`**: mọi tài khoản tự đăng ký qua API công khai
 * đều là `analyst`. Tài khoản `admin` chỉ được tạo bởi **admin bootstrap** khi
 * khởi động ứng dụng (`ADMIN_EMAIL` + `ADMIN_PASSWORD`).
 */
export interface RegisterInput {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
}

export interface LoginInput { email: string; password: string; remember_me?: boolean }

/** Kết quả đăng nhập qua Google (AUTH-03) — cùng shape với `login` + `provider`. */
export interface GoogleLoginResult {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  device_name: string;
  remember_me: boolean;
  expires_at: string;
  user: { id: string; email: string; role: 'admin' | 'analyst' };
  provider: 'google';
}
