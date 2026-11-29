/** AUTH — Service (Template Simple). */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  isAccountLocked,
  AUTH_USER_LOOKUP_PORT,
  PASSWORD_HASHER_PORT,
  type AuthUserLookupPort,
  type PasswordHasherPort,
  AUTH_SESSION_PORT,
  type AuthSessionPort,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_BYTES,
  AUTH_SESSION_POLICY_PORT,
  AUTH_TOKEN_ISSUER_PORT,
  type AuthSessionPolicyPort,
  type AuthTokenIssuerPort,
  GOOGLE_OAUTH_PORT,
  type GoogleOAuthPort,
  type GoogleProfile,
  type GoogleLoginResult,
  LoginInput,
  RegisterInput,
} from './auth.types';
import { SecurityAlertService } from './security-alert.service';
import {
  UnauthenticatedError,
  ValidationError,
  DomainError,
  RateLimitExceededError,
  ConflictError,
  ERROR_CODES,
  ForbiddenError,
  TokenExpiredError,
  TokenInvalidError,
  NotFoundError,
} from '../../shared/domain/errors';
import { computeSha256Buffer } from '../../shared/domain/crypto/crypto.util';
import { EMAIL_SENDER_PORT, type EmailSenderPort } from '../../shared/application/ports/email.port';
import { passwordResetOtpTemplate } from '../../shared/domain/utils/email-templates';
import * as crypto from 'crypto';
import { detectDeviceName } from '../../shared/domain/utils/device-detector.util';
import { StatusError } from '../../shared/application/errors';

/** Hạn hiệu lực của OTP (phút) — §3.5.5 quy tắc 5. */
const OTP_TTL_MINUTES = 10;

/** Số lần gửi tối đa trong 1 giờ. */
const MAX_SENDS_PER_WINDOW = 5;

/** Cửa sổ giới hạn tần suất (ms). */
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(AUTH_USER_LOOKUP_PORT)
    private readonly users: AuthUserLookupPort,
    @Inject(PASSWORD_HASHER_PORT)
    private readonly hasher: PasswordHasherPort,
    @Inject(AUTH_SESSION_PORT)
    private readonly sessions: AuthSessionPort,
    @Optional()
    private readonly securityAlerts: SecurityAlertService,
    @Optional()
    @Inject(EMAIL_SENDER_PORT)
    private readonly email: EmailSenderPort,
    @Inject(AUTH_SESSION_POLICY_PORT)
    private readonly policy: AuthSessionPolicyPort,
    @Inject(AUTH_TOKEN_ISSUER_PORT)
    private readonly tokens: AuthTokenIssuerPort,
    @Inject(GOOGLE_OAUTH_PORT)
    private readonly google: GoogleOAuthPort,
  ) {}

  async changePassword(
    userId: string,
    currentSessionId: string | undefined,
    currentPassword: string,
    newPassword: string,
    confirmPassword: string,
  ): Promise<{ message: string }> {
    if (newPassword !== confirmPassword)
      throw new ValidationError('Hai lần nhập mật khẩu mới không khớp.');
    const u = await (
      this.users as unknown as {
        findByIdWithResetSecret(
          id: string,
        ): Promise<{
          id: string;
          email: string;
          status: string;
          passwordHash?: string | null;
        } | null>;
        setPasswordHash(id: string, h: string): Promise<boolean>;
      }
    ).findByIdWithResetSecret(userId);
    if (!u || !u.passwordHash)
      throw new ValidationError('Không xác minh được mật khẩu hiện tại.');
    if (isAccountLocked(u.status))
      throw new UnauthenticatedError('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.',);
    const ok = await this.hasher.compare(currentPassword, u.passwordHash);
    if (!ok) throw new ValidationError('Mật khẩu hiện tại không đúng.');
    const same = await this.hasher.compare(newPassword, u.passwordHash);
    if (same) throw new ValidationError('Mật khẩu mới phải khác mật khẩu hiện tại.');
    const hash = await this.hasher.hash(newPassword);
    await (
      this.users as unknown as { setPasswordHash(id: string, h: string): Promise<boolean> }
    ).setPasswordHash(userId, hash);
    // Giữ phiên hiện tại, thu hồi các phiên khác
    try {
      const actives = await this.sessions.findActiveSessions(userId);
      for (const s of actives) {
        if (currentSessionId && s.id === currentSessionId) continue;
        await this.sessions.revokeSession(userId, s.id).catch(() => undefined);
      }
    } catch {
      /* không chặn đổi mật khẩu vì lỗi thu hồi phiên */
    }
    this.logger.log(`[AUTH-07] Đổi mật khẩu thành công cho user ${userId}; giữ phiên hiện tại.`);
    // Cảnh báo bảo mật — email bắt buộc (Phần 9 v3 §3.5.5).
    // Lỗi gửi KHÔNG làm fail thao tác đổi mật khẩu.
    await this.securityAlerts?.send(
      u.email ?? null,
      'Mật khẩu đã được thay đổi',
      'Mật khẩu của bạn vừa được thay đổi. Các phiên đăng nhập khác đã bị đăng xuất.',
    );
    return { message: 'Đổi mật khẩu thành công.' };
  }

  /**
   * Luồng (AUTH-05 — Phần 9 v3 §3.5.5):
   *   1. Chuẩn hoá email; email không tồn tại → trả thông báo trung tính
   *      (không rò rỉ email nào đã có tài khoản).
   *   2. Giới hạn tần suất: tối đa 5 lần gửi / 1 giờ → `LIMIT_EXCEEDED` (429).
   *   3. Sinh OTP 6 số, lưu **dạng hash** (SHA-256 của `otp:{email}:{otp}`), hạn 10 phút.
   *   4. Gửi email chứa mã OTP.
   *
   * Quy tắc bắt buộc:
   *   - OTP lưu dạng hash trong `user.password_reset_otp_hash`, hạn 10 phút,
   *     tối đa 5 lần thử sai → khoá OTP (§3.5.5 quy tắc 5).
   *   - Lỗi gửi email **không** làm fail thao tác chính — log cảnh báo (§3.5.5 quy tắc 3).
   *   - KHÔNG trả OTP ra API response (chống rò rỉ) — chỉ gửi qua email.
   */
  async forgotPassword(emailRaw: string): Promise<{ message: string }> {
    const email = emailRaw.toLowerCase().trim();
    const neutral = {
      message: `Nếu email tồn tại trong hệ thống, mã OTP đã được gửi. Mã có hiệu lực ${OTP_TTL_MINUTES} phút.`,
    };
    try {
      const existing = await this.users.findByEmailWithResetSecret(email);
      if (!existing) return neutral;
      if (isAccountLocked(existing.status)) return neutral;
      const now = new Date();
      const windowStart = existing.windowStart ? new Date(existing.windowStart) : null;
      let sentCount = existing.sentCount ?? 0;
      let win: Date | null = windowStart;
      if (!win || now.getTime() - win.getTime() > RATE_LIMIT_WINDOW_MS) {
        sentCount = 0;
        win = now;
      }
      if (sentCount >= MAX_SENDS_PER_WINDOW) {
        throw new RateLimitExceededError(
          `Bạn đã gửi OTP quá ${MAX_SENDS_PER_WINDOW} lần trong 1 giờ. Vui lòng thử lại sau.`,
          {
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((RATE_LIMIT_WINDOW_MS - (now.getTime() - (win?.getTime() ?? now.getTime()))) / 1000),
            ),
          },
        );
      }
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const tokenHash = computeSha256Buffer(`otp:${email}:${otp}`);
      const expiresAt = new Date(now.getTime() + OTP_TTL_MINUTES * 60 * 1000);
      await this.users.setPasswordResetOtp(
        email,
        tokenHash,
        expiresAt,
        sentCount + 1,
        win ?? now,
      );

      await this.sendOtpEmail(email, otp);
    } catch (e) {
      if (e instanceof DomainError) throw e;
      this.logger.error(`forgotPassword lỗi: ${(e as Error).message}`);
    }
    return neutral;
  }

  /**
   * Gửi email chứa mã OTP.
   *
   * Lỗi gửi **không** làm fail thao tác chính — chỉ log cảnh báo
   * (§3.5.5 quy tắc 3). OTP vẫn được lưu để người dùng có thể thử lại
   * (hoặc quản trị viên hỗ trợ nếu hạ tầng email đang lỗi).
   */
  private async sendOtpEmail(email: string, otp: string): Promise<void> {
    if (!this.email?.isConfigured()) {
      this.logger.warn(
        `[AUTH-05] Chưa cấu hình SMTP — không gửi được OTP cho ${email}. ` +
          'Cần đặt SMTP_HOST/SMTP_USER/SMTP_PASS.',
      );
      return;
    }
    const draft = passwordResetOtpTemplate(otp, OTP_TTL_MINUTES);
    try {
      const ok = await this.email.send({
        to: email,
        template: 'password_reset_otp',
        subject: draft.subject,
        html: draft.html,
        text: draft.text,
      });
      if (ok) {
        this.logger.log(`[AUTH-05] Đã gửi OTP đặt lại mật khẩu tới ${email}.`);
      } else {
        this.logger.warn(`[AUTH-05] Gửi OTP tới ${email} không thành công.`);
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[AUTH-05] Lỗi khi gửi OTP tới ${email}: ${msg}`);
    }
  }

  /**
   * Luồng nghiệp vụ (xem `docs/restructures/3_business_workflows_v6.md` UC-34):
   *   1. Đổi `code` → hồ sơ Google (adapter lo phần HTTP + verify id_token).
   *   2. `email_verified` phải là `true` → nếu không: `VALIDATION_ERROR`.
   *   3. `google_id` đã gắn với tài khoản nào → đăng nhập tài khoản đó.
   *      - Tài khoản `blocked` → `FORBIDDEN`.
   *   4. `google_id` chưa gắn NHƯNG email đã có tài khoản → **liên kết tự động**
   *      (email đã được Google xác minh `email_verified = true` → đủ cơ sở tin cậy).
   *      Gắn `google_id` vào tài khoản đó rồi đăng nhập. Mật khẩu (nếu có) giữ nguyên.
   *   5. Cả hai đều mới → tạo tài khoản (role `analyst`, không có mật khẩu).
   *   6. Tạo phiên + phát access/refresh token.
   */
  async loginWithGoogle(
    code: string,
    state: string,
    expectedState: string,
    ipAddress?: string,
    userAgent?: string,
    rememberMe = false,
  ): Promise<GoogleLoginResult> {
    const profile = await this.google.exchangeCode(code, state, expectedState);
    this.assertEmailVerified(profile);

    const email = profile.email.toLowerCase().trim();
    const linked = await this.users.findByGoogleId(profile.googleId);
    let user = linked;

    if (!user) {
      // `google_id` chưa gắn — kiểm tra email có sẵn tài khoản chưa.
      // Nếu có → liên kết tự động: email đã được Google xác minh
      // (`email_verified = true`) nên đủ cơ sở tin cậy để gắn `google_id`.
      // Mật khẩu hiện có (nếu có) được giữ nguyên — người dùng vẫn đăng nhập
      // được bằng cả mật khẩu lẫn Google.
      const existing = await this.users.findByEmail(email);
      if (existing) {
        const linked = await this.users.linkGoogleId(existing.id, profile.googleId);
        if (!linked) {
          throw new ConflictError( 'Không thể liên kết tài khoản Google. Định danh Google này đã được gắn với một tài khoản khác.');
        }
        this.logger.log(
          `[AUTH-03] Đã liên kết tự động tài khoản Google với tài khoản hiện có (email đã được xác minh).`,
        );
        user = linked;
      } else {
        user = await this.users.createWithGoogle({
          email,
          googleId: profile.googleId,
          firstName: profile.firstName,
          lastName: profile.lastName,
          avatarUrl: profile.avatarUrl ?? null,
        });
      }
    }

    if (isAccountLocked(user.status)) {
      throw new ForbiddenError( 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.');
    }

    return this.issueSession(user, ipAddress, userAgent, rememberMe);
  }

  /** Dựng URL chuyển hướng tới Google (kèm state chống CSRF). */
  buildAuthorizationUrl(state: string): string {
    return this.google.buildAuthorizationUrl(state);
  }

  private assertEmailVerified(profile: GoogleProfile): void {
    if (!profile.emailVerified) {
      throw new StatusError(401, ERROR_CODES.VALIDATION_ERROR, 'Email của tài khoản Google chưa được xác minh. Không thể đăng nhập.');
    }
  }

  private async issueSession(
    user: { id: string; email: string; role: string },
    ipAddress?: string,
    userAgent?: string,
    rememberMe = false,
  ): Promise<GoogleLoginResult> {
    const rawRefreshToken = crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('hex');
    const refreshTokenHash = computeSha256Buffer(rawRefreshToken);
    const expiresAt = new Date(Date.now() + this.policy.refreshTtlMs(rememberMe));
    const resolvedDeviceName = detectDeviceName(userAgent);
    const session = await this.sessions.createSession({
      userId: user.id,
      refreshTokenHash,
      deviceName: resolvedDeviceName,
      ipAddress,
      userAgent,
      rememberMe,
      expiresAt,
    });
    const accessToken = this.tokens.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id,
    });
    return {
      access_token: accessToken,
      refresh_token: rawRefreshToken,
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      device_name: resolvedDeviceName,
      remember_me: rememberMe,
      expires_at: expiresAt.toISOString(),
      user: { id: user.id, email: user.email, role: user.role as 'admin' | 'analyst' },
      provider: 'google',
    };
  }

  async login(dto: LoginInput, ipAddress?: string, userAgent?: string): Promise<{ access_token: string; refresh_token: string; expires_in: number; device_name: string; remember_me: boolean; expires_at: string; user: { id: string; email: string; role: "admin" | "analyst"; }; }> {
    const user = await this.users.findByEmail(dto.email, true);
    if (!user || !user.passwordHash)
      throw new UnauthenticatedError('Email hoặc mật khẩu không chính xác');
    if (isAccountLocked(user.status))
      throw new UnauthenticatedError('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.',);
    const ok = await this.hasher.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthenticatedError('Email hoặc mật khẩu không chính xác');
    const rawRefreshToken = crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('hex');
    const refreshTokenHash = computeSha256Buffer(rawRefreshToken);
    // Hạn phiên do policy quyết định (7 ngày mặc định, 30 ngày nếu "ghi nhớ đăng nhập").
    const rememberMe = dto.remember_me === true;
    const expiresAt = new Date(Date.now() + this.policy.refreshTtlMs(rememberMe));
    const resolvedDeviceName = detectDeviceName(userAgent);
    const session = await this.sessions.createSession({
      userId: user.id,
      refreshTokenHash,
      deviceName: resolvedDeviceName,
      ipAddress,
      userAgent,
      rememberMe,
      expiresAt,
    });
    const accessToken = this.tokens.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id,
    });
    return {
      access_token: accessToken,
      refresh_token: rawRefreshToken,
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      device_name: resolvedDeviceName,
      remember_me: rememberMe,
      expires_at: expiresAt.toISOString(),
      user: { id: user.id, email: user.email, role: user.role },
    };
  }

  async logout(sessionId?: string): Promise<{ message: string; }> {
    if (sessionId) await this.sessions.revokeSessionById(sessionId);
    return { message: 'Đăng xuất thành công' };
  }

  async refreshAccessToken(rawRefreshToken: string): Promise<{ access_token: string; refresh_token: string; expires_in: number; remember_me: boolean; expires_at: string; }> {
    const refreshTokenHash = computeSha256Buffer(rawRefreshToken);
    const session = await this.sessions.findSessionByTokenHash(refreshTokenHash);
    if (session) {
      // `session.expires_at` là nguồn sự thật của hạn phiên (không phải `exp` của JWT).
      if (new Date(session.expiresAt).getTime() <= Date.now()) {
        throw new TokenExpiredError( 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
      const user = await this.users.findById(session.userId);
      if (!user || isAccountLocked(user.status) || user.deletedAt !== null) {
        throw new UnauthenticatedError('Tài khoản liên kết không còn hoạt động');
      }
      // Rotation: revoke session cũ, tạo session mới.
      //
      // OPEN-02 — **gia hạn trượt (sliding expiration)**: `expiresAt` của session
      // mới = `now + TTL` (KHÔNG phải `expiresAt` cũ). Mỗi lần refresh, phiên
      // được kéo dài thêm một TTL → phiên có thể sống vô hạn nếu client refresh
      // liên tục.
      //
      // Hệ quả đã được xử lý: tái sử dụng refresh token đã thu hồi ⇒ thu hồi
      // **toàn bộ** phiên của user (`AUTH-12`, xem nhánh bên dưới).
      await this.sessions.revokeSessionById(session.id).catch(() => undefined);
      const rawNew = crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('hex');
      const newHash = computeSha256Buffer(rawNew);
      const rememberMe = session.rememberMe === true;
      const created = await this.sessions.createSession({
        userId: session.userId,
        refreshTokenHash: newHash,
        deviceName: session.deviceName ?? undefined,
        ipAddress: session.ipAddress ?? undefined,
        userAgent: session.userAgent ?? undefined,
        rememberMe,
        expiresAt: new Date(Date.now() + this.policy.refreshTtlMs(rememberMe)),
      });
      await this.sessions.touchSession(created.id, new Date()).catch(() => undefined);
      const newAccessToken = this.tokens.sign({
        sub: user.id,
        email: user.email,
        role: user.role,
        sessionId: created.id,
      });
      return {
        access_token: newAccessToken,
        refresh_token: rawNew,
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        remember_me: rememberMe,
        expires_at: created.expiresAt.toISOString(),
      };
    }
    // Không thấy session còn hiệu lực => kiểm tra có phải reuse token cũ đã revoke không
    try {
      const revoked = await this.sessions.findSessionByTokenHashIncludingRevoked(refreshTokenHash);
      if (revoked) {
        await this.sessions.revokeAllUserSessions(revoked.userId).catch(() => undefined);
        this.logger.warn(
          `[AUTH-12] Phát hiện tái sử dụng refresh token — đã thu hồi toàn bộ phiên của user ${revoked.userId}.`,
        );
        // Cảnh báo bảo mật — email bắt buộc (Phần 9 v3 §3.5.5).
        // Lỗi gửi KHÔNG làm fail luồng xác thực.
        const owner = await this.users.findById(revoked.userId).catch(() => null);
        await this.securityAlerts?.send(
          owner?.email ?? null,
          'Phát hiện tái sử dụng refresh token',
          'Hệ thống phát hiện một refresh token đã bị thu hồi được sử dụng lại. ' +
            'Toàn bộ phiên đăng nhập của bạn đã bị đăng xuất. Nếu không phải bạn, hãy đổi mật khẩu ngay.',
        );
        throw new TokenInvalidError( 'Phiên đã bị thu hồi do phát hiện tái sử dụng token. Vui lòng đăng nhập lại.');
      }
    } catch (e) {
      if (e instanceof DomainError) throw e;
    }
    throw new TokenExpiredError( 'Refresh token không hợp lệ hoặc đã hết hạn');
  }

  async register(dto: RegisterInput): Promise<{ id: string; email: string; first_name: string; last_name: string; role: "admin" | "analyst"; created_at: Date; }> {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.users.findByEmail(email);
    if (existing) {
      throw new ConflictError('Email này đã được sử dụng bởi một tài khoản khác');
    }
    const passwordHash = await this.hasher.hash(dto.password);
    // Đặc tả §3.34.1: không có endpoint công khai để tự phong admin — ép analyst.
    const created = await this.users.create({
      email,
      passwordHash,
      firstName: dto.first_name,
      lastName: dto.last_name,
      role: 'analyst',
    });
    return {
      id: created.id,
      email: created.email,
      first_name: dto.first_name,
      last_name: dto.last_name,
      role: created.role,
      created_at: (created as unknown as { createdAt?: Date }).createdAt ?? new Date(),
    };
  }

  async resetPassword(emailRaw: string, otp: string, newPassword: string): Promise<{ message: string }> {
    const email = emailRaw.toLowerCase().trim();
    const st = await this.users.findByEmailWithResetSecret(email);
    if (!st || !st.tokenHash || !st.expiresAt)
      throw new ValidationError('Mã OTP không hợp lệ hoặc đã hết hạn. Vui lòng gửi lại mã mới.',);
    if (isAccountLocked(st.status))
      throw new UnauthenticatedError('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.',);
    if (new Date() > new Date(st.expiresAt)) {
      await this.users.clearPasswordReset(email);
      throw new ValidationError('Mã OTP đã hết hạn (10 phút). Vui lòng gửi lại mã mới.');
    }
    if ((st.attempts ?? 0) >= 3) {
      await this.users.clearPasswordReset(email);
      throw new ValidationError('Bạn đã nhập sai OTP quá 3 lần. OTP đã bị vô hiệu hoá, vui lòng gửi lại mã mới.',);
    }
    const expect = computeSha256Buffer(`otp:${email}:${otp.trim()}`);
    if (expect !== st.tokenHash) {
      const n = await this.users.incrementResetAttempts(email);
      if (n >= 3) {
        await this.users.clearPasswordReset(email);
        throw new ValidationError('Bạn đã nhập sai OTP quá 3 lần. OTP đã bị vô hiệu hoá, vui lòng gửi lại mã mới.',);
      }
      throw new ValidationError(`Mã OTP không đúng (còn ${3 - n} lần thử).`);
    }
    const hash = await this.hasher.hash(newPassword);
    await this.users.setPasswordHash(st.id, hash);
    await this.users.clearPasswordReset(email);
    await this.sessions.revokeAllUserSessions(st.id);
    this.logger.log(
      `[AUTH-06] Đặt lại mật khẩu thành công cho ${email}; đã thu hồi toàn bộ phiên.`,
    );
    // Cảnh báo bảo mật — email bắt buộc (Phần 9 v3 §3.5.5).
    await this.securityAlerts?.send(
      email,
      'Mật khẩu đã được đặt lại',
      'Mật khẩu của bạn vừa được đặt lại qua OTP. Toàn bộ phiên đăng nhập cũ đã bị đăng xuất.',
    );
    return { message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.' };
  }

  async revokeSession(userId: string, sessionId: string): Promise<{ message: string; }> {
    const success = await this.sessions.revokeSession(userId, sessionId);
    if (!success)
      throw new ValidationError('Không tìm thấy phiên đăng nhập hoặc phiên đã bị thu hồi trước đó',);
    return { message: 'Đã thu hồi phiên đăng nhập thành công' };
  }

  async getSessionById(userId: string, sessionId: string): Promise<{ id: string; device_name: string | null; ip_address: string | null; user_agent: string | null; is_revoked: boolean; remember_me: boolean; last_used_at: string | null; expires_at: string; created_at: string | null; }> {
    const session = await this.sessions.findSessionById(sessionId);
    // Trả về 404 (không phải 403) để không lộ sự tồn tại của phiên của người khác.
    if (!session || session.userId !== userId) {
      throw new NotFoundError('Không tìm thấy phiên đăng nhập');
    }
    return {
      id: session.id,
      device_name: session.deviceName ?? null,
      ip_address: session.ipAddress ?? null,
      user_agent: session.userAgent ?? null,
      is_revoked: session.isRevoked,
      remember_me: session.rememberMe === true,
      last_used_at: session.lastUsedAt ? new Date(session.lastUsedAt).toISOString() : null,
      expires_at: new Date(session.expiresAt).toISOString(),
      created_at: session.createdAt ? new Date(session.createdAt).toISOString() : null,
    };
  }

  async getSessions(userId: string): Promise<{ id: string; device_name: string | null; ip_address: string | null; user_agent: string | null; is_revoked: boolean; remember_me: boolean; last_used_at: string | null; expires_at: string; created_at: string | null; }[]> {
    const sessions = await this.sessions.findActiveSessions(userId);
    return sessions.map((s) => ({
      id: s.id,
      device_name: s.deviceName ?? null,
      ip_address: s.ipAddress ?? null,
      user_agent: s.userAgent ?? null,
      is_revoked: s.isRevoked,
      remember_me: s.rememberMe === true,
      last_used_at: s.lastUsedAt ? new Date(s.lastUsedAt).toISOString() : null,
      expires_at: new Date(s.expiresAt).toISOString(),
      created_at: s.createdAt ? new Date(s.createdAt).toISOString() : null,
    }));
  }
}
