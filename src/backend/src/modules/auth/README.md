# Module `auth` — Xác Thực Và Phiên Đăng Nhập

Cơ chế đăng nhập duy nhất của toàn hệ thống. Sở hữu luồng đăng ký, đăng nhập, làm mới token, đăng xuất, quên/đặt lại/đổi mật khẩu, Google OAuth và quản lý phiên. Không sở hữu collection riêng — mọi thao tác người dùng và phiên đều ủy quyền sang module `users` qua hai cổng `AUTH_USER_LOOKUP_PORT` và `AUTH_SESSION_PORT`. Template: Simple, 16 tệp `.ts`.

## 1. Vị trí và vai trò

- Đường dẫn: `src/backend/src/modules/auth/`
- Template: Simple (phẳng/service-based, 16 tệp `.ts`).
- Sở hữu: không sở hữu collection riêng (`users` và `usersessions` thuộc module `users`).
- Cung cấp: `JwtStrategy` và `PassportModule` (qua `AuthModule`); `AuthService`, `SecurityAlertService`, 6 token port (`AUTH_USER_LOOKUP_PORT`, `AUTH_SESSION_PORT`, `AUTH_TOKEN_ISSUER_PORT`, `AUTH_SESSION_POLICY_PORT`, `PASSWORD_HASHER_PORT`, `GOOGLE_OAUTH_PORT`), `PASSWORD_MIN_LENGTH` / `PASSWORD_MAX_LENGTH` / `isPasswordLengthValid`, `AUTH_EVENTS` (qua [`index.ts`](./index.ts)).
- Phụ thuộc: `users` (`UsersModule`, `USER_REPOSITORY_PORT`, `canUserLogin`, `User`, `UserSession`), `shared` (`JwtAuthGuard`, `@Public()`, `@CurrentUser()`, `ZodValidationPipe`, `EmailSchema`/`PasswordSchema`, `EMAIL_SENDER_PORT`, mẫu email OTP & cảnh báo bảo mật, `computeSha256Buffer`, `detectDeviceName`, `parseDurationMs`, lỗi chuẩn). Không phụ thuộc `workspaces` hay `projects`.
- Được dùng bởi: không có module nghiệp vụ nào trong `src/modules/` import từ `../auth`; `AppModule` nạp `AuthModule` để kích hoạt `JwtStrategy` cho `JwtAuthGuard` toàn hệ thống và chạy `AdminBootstrapService` lúc khởi động.

## 2. Cây thư mục đầy đủ (16 tệp `.ts`)

```text
auth/
├── auth.controller.ts                 # @Controller('auth'), 13 route + Zod schema (Register/Login/Refresh/Password)
├── auth-swagger.responses.ts          # Helper ApiAuthSuccess, ApiAuthError và dữ liệu ví dụ OpenAPI
├── google-redirect.util.ts            # normalizeFrontendOrigin, buildFrontendRedirectUrl (token trong fragment #)
├── auth.service.ts                    # AuthService: 12 method xác thực, mật khẩu, Google OAuth, phiên đăng nhập
├── security-alert.service.ts          # SecurityAlertService: gửi email cảnh báo bảo mật bắt buộc (nuốt lỗi SMTP)
├── admin-bootstrap.service.ts         # AdminBootstrapService: tạo admin từ ADMIN_EMAIL/ADMIN_PASSWORD (idempotent)
├── jwt.strategy.ts                    # PassportStrategy('jwt'): xác thực Bearer token + kiểm tra canUserLogin
├── bcrypt-hasher.adapter.ts           # Hiện thực PASSWORD_HASHER_PORT (bcrypt, SALT_ROUNDS mặc định 12)
├── env-auth-session-policy.adapter.ts # Hiện thực AUTH_SESSION_POLICY_PORT (đọc TTL 7d / 30d từ biến môi trường)
├── google-oauth.adapter.ts            # Hiện thực GOOGLE_OAUTH_PORT (Authorization Code + state, verify RS256 JWKS)
├── jwt-issuer.adapter.ts              # Hiện thực AUTH_TOKEN_ISSUER_PORT (sign/verify JWT access token)
├── users-auth-lookup.adapter.ts       # Hiện thực AUTH_USER_LOOKUP_PORT qua USER_REPOSITORY_PORT
├── users-auth-session.adapter.ts      # Hiện thực AUTH_SESSION_PORT qua USER_REPOSITORY_PORT
├── auth.types.ts                      # Hằng TTL/mật khẩu, AUTH_EVENTS, 6 token port và kiểu dữ liệu vào/ra
├── auth.module.ts                     # Khai báo PassportModule, JwtModule, AuthController, service và 6 adapter
└── index.ts                           # Public contract của module
```

## 3. Mô hình nghiệp vụ, cổng và thành phần phụ trợ ([`auth.types.ts`](./auth.types.ts), [`jwt.strategy.ts`](./jwt.strategy.ts), [`google-oauth.adapter.ts`](./google-oauth.adapter.ts), [`admin-bootstrap.service.ts`](./admin-bootstrap.service.ts), [`security-alert.service.ts`](./security-alert.service.ts))

- Chính sách mật khẩu & phiên: `PASSWORD_MIN_LENGTH` (8), `PASSWORD_MAX_LENGTH` (100), `DEFAULT_SALT_ROUNDS` (12). Access token là JWT ngắn hạn (`ACCESS_TOKEN_TTL_SECONDS = 900`, `JWT_ACCESS_EXPIRATION` mặc định `15m`). Refresh token là chuỗi ngẫu nhiên `REFRESH_TOKEN_BYTES` (40 byte hex, không phải JWT), lưu hash SHA-256; hạn phiên do `EnvAuthSessionPolicyAdapter` đọc từ `JWT_REFRESH_EXPIRATION` (mặc định 7 ngày — `REFRESH_TOKEN_TTL_MS`) hoặc `JWT_REFRESH_REMEMBER_EXPIRATION` (mặc định 30 ngày — `REMEMBER_ME_REFRESH_TOKEN_TTL_MS` khi `remember_me`).
- Sự kiện & cảnh báo bảo mật: `AUTH_EVENTS` (`auth.logged_in`, `auth.logged_out`, `auth.refreshed`, `auth.password_reset_requested`). `SecurityAlertService.send(email, alertTitle, detail)` gửi email bắt buộc qua `EMAIL_SENDER_PORT` (bất kể công tắc `notifications_enabled`, không làm hỏng luồng chính khi lỗi SMTP) khi đổi mật khẩu, đặt lại mật khẩu hoặc phát hiện tái sử dụng refresh token.
- Khởi tạo quản trị viên: `AdminBootstrapService` (`OnModuleInit`) đọc `ADMIN_EMAIL` + `ADMIN_PASSWORD`, gọi `bootstrap()` để tạo tài khoản `admin` một lần nếu chưa tồn tại (idempotent, không ghi đè mật khẩu cũ).
- Chiến lược JWT & adapter:
  - `JwtStrategy`: trích Bearer token, xác minh bằng `JWT_ACCESS_SECRET`, tra cứu `USER_REPOSITORY_PORT.findById` và kiểm tra `canUserLogin(user.status, user.deletedAt)` trên mỗi request.
  - `UsersAuthLookupAdapter` & `UsersAuthSessionAdapter`: chuyển đổi entity `User` / `UserSession` sang `AuthUserLookup` / `AuthSessionRecord`.
  - `GoogleOAuthAdapter` (`GOOGLE_OAUTH_PORT`): luồng OAuth 2.0 Authorization Code + `state` chống CSRF (`isConfigured`, `buildAuthorizationUrl`, `exchangeCode`), xác minh chữ ký RS256 của `id_token` bằng JWKS Google (fallback `userinfo`); thiếu bất kỳ biến nào trong `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_REDIRECT_URI` sẽ ném lỗi 501 (`DEPENDENCY_UNAVAILABLE`). [`google-redirect.util.ts`](./google-redirect.util.ts) chuẩn hóa origin `APP_URL` và gắn token/mã lỗi vào fragment `#` (chống open redirect, không lộ token vào access log).

## 4. Method của `AuthService` ([`auth.service.ts`](./auth.service.ts) — 12 method)

| Method | Mô tả |
|---|---|
| `register(dto)` | Đăng ký tài khoản mới (chuẩn hóa email, kiểm tra trùng `ConflictError`, băm mật khẩu, ép `role = 'analyst'`). |
| `login(dto, ipAddress?, userAgent?)` | Xác minh email/mật khẩu, chặn tài khoản `blocked`, tạo phiên + refresh token 40 byte (lưu SHA-256) và ký JWT access token. |
| `loginWithGoogle(code, state, expectedState, ipAddress?, userAgent?, rememberMe?)` | Đổi mã OAuth, bắt buộc `emailVerified === true`, đăng nhập theo `googleId` hoặc tự động liên kết email sẵn có / tạo tài khoản mới (`analyst`), chặn `blocked` (`ForbiddenError`). |
| `buildAuthorizationUrl(state)` | Dựng URL chuyển hướng tới trang xác thực Google kèm `state` chống CSRF. |
| `refreshAccessToken(rawRefreshToken)` | Kiểm tra `expiresAt` và trạng thái tài khoản, xoay vòng phiên theo gia hạn trượt; nếu phát hiện tái sử dụng token đã thu hồi thì thu hồi toàn bộ phiên của user và gửi cảnh báo bảo mật (`TokenInvalidError`). |
| `logout(sessionId?)` | Thu hồi phiên đăng nhập hiện hành theo `sessionId`. |
| `forgotPassword(emailRaw)` | Luôn trả thông điệp trung lập; giới hạn tối đa 5 lần gửi OTP/giờ/tài khoản (`RateLimitExceededError`), sinh OTP 6 chữ số (hash SHA-256, TTL 10 phút) và gửi email. |
| `resetPassword(emailRaw, otp, newPassword)` | Kiểm tra OTP (hết hạn 10 phút, khóa và xóa OTP khi nhập sai đủ 3 lần), cập nhật mật khẩu, thu hồi toàn bộ phiên và gửi cảnh báo bảo mật. |
| `changePassword(userId, currentSessionId, currentPassword, newPassword, confirmPassword)` | Xác minh mật khẩu hiện tại, chặn trùng mật khẩu cũ, đặt mật khẩu mới, thu hồi các phiên khác nhưng giữ phiên hiện tại và gửi cảnh báo bảo mật. |
| `getSessions(userId)` | Liệt kê các phiên đăng nhập đang hoạt động của người dùng. |
| `getSessionById(userId, sessionId)` | Chi tiết một phiên đăng nhập của chính người dùng (sai chủ sở hữu hoặc không tồn tại đều trả `NotFoundError` 404). |
| `revokeSession(userId, sessionId)` | Thu hồi từ xa một phiên thuộc đúng `userId`. |

## 5. Route đầy đủ ([`auth.controller.ts`](./auth.controller.ts) — 13 route)

| Phương thức | Đường dẫn đầy đủ | Bảo vệ | Mô tả |
|---|---|---|---|
| POST | `/api/v1/auth/register` | `@Public()` + throttle 100/giờ | Đăng ký analyst mới (F1.1). |
| POST | `/api/v1/auth/login` | `@Public()` + throttle 100/giờ | Đăng nhập, hỗ trợ `remember_me` và bí danh cũ `rememberMe` (F1.2). |
| POST | `/api/v1/auth/refresh` | `@Public()` + throttle 100/giờ | Gia hạn access token và xoay vòng refresh token (F1.3). |
| POST | `/api/v1/auth/forgot-password` | `@Public()` + throttle 500/giờ | Gửi OTP 6 chữ số, TTL 10 phút (AUTH-05). |
| POST | `/api/v1/auth/reset-password` | `@Public()` + throttle 100/giờ | Đặt lại mật khẩu bằng OTP, thu hồi mọi phiên (AUTH-06). |
| POST | `/api/v1/auth/change-password` | JWT + throttle 500/giờ | Đổi mật khẩu, giữ phiên hiện tại (AUTH-07). |
| GET | `/api/v1/auth/google` | `@Public()` | Đặt cookie `google_oauth_state` (và `google_oauth_format` nếu có), chuyển hướng 302 tới Google; thiếu cấu hình trả 501 (AUTH-03). |
| GET | `/api/v1/auth/google/callback` | `@Public()` | Đối chiếu và xóa cookie `google_oauth_state`, trả JSON envelope (mặc định) hoặc redirect về `APP_URL` kèm fragment `#` (AUTH-03). |
| POST | `/api/v1/auth/logout` | JWT | Thu hồi phiên hiện hành (F1.4). |
| GET | `/api/v1/auth/sessions` | JWT | Danh sách phiên đang hoạt động (F1.8). |
| GET | `/api/v1/auth/sessions/me` | JWT | Chi tiết phiên hiện tại (lấy `sessionId` từ JWT). **Khai báo trước `sessions/:id` để không bị nuốt route.** |
| GET | `/api/v1/auth/sessions/:id` | JWT | Chi tiết một phiên của chính người dùng. |
| DELETE | `/api/v1/auth/sessions/:id` | JWT | Thu hồi phiên đăng nhập từ xa (F1.10). |

## 6. Bất biến và cấm kỵ

- Refresh token là chuỗi ngẫu nhiên 40 byte, chỉ lưu SHA-256 trong `usersessions`; nguồn hết hạn thật là `usersessions.expires_at`. Tái sử dụng refresh token đã thu hồi sẽ thu hồi toàn bộ phiên của tài khoản đó.
- `password_hash` và các trường `password_reset_*` đặt `select: false` ở `user.schema.ts` (module `users`); `auth` không bao giờ trả `passwordHash` hay mã OTP qua API.
- Không có endpoint tự phong `admin`: `RegisterSchema` dùng `.strict()` từ chối trường lạ (như `role`), `admin` chỉ sinh từ `AdminBootstrapService`.
- `remember_me` là tên trường chuẩn; `rememberMe` chỉ giữ để tương thích ngược (gửi đồng thời cả hai với giá trị khác nhau trả `400 VALIDATION_ERROR`).
- Đổi mật khẩu giữ phiên hiện tại và thu hồi các phiên khác; đặt lại mật khẩu bằng OTP thu hồi toàn bộ phiên.
- Tài khoản `blocked` hoặc đã xóa mềm bị chặn ở cả bước đăng nhập, làm mới token và xác thực mỗi request JWT (`JwtStrategy`).
- Module khác chỉ import qua [`index.ts`](./index.ts), không import sâu tệp nội bộ.

## 7. Test liên quan

`test/unit/auth/` (`auth-admin-bootstrap.spec.ts`, `step6-google-oauth.spec.ts`), `test/unit/workflows/` (`step1-services.spec.ts`, `step1-remember-me-and-issue-needs-info.spec.ts`, `gap-analysis-p2-p3.spec.ts`), `test/e2e/auth-flow.e2e-spec.ts`, `test/e2e/security/` (`google-oauth.e2e-spec.ts`, `google-oauth-cookie.e2e-spec.ts`, `cookie-parser-regression.e2e-spec.ts`).
