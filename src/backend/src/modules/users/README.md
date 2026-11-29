# Module `users` — Hồ Sơ, Phiên, Quản Trị

Sở hữu danh tính người dùng và collection `usersessions`. Là nguồn thật cho `auth` tra cứu. Cung cấp API hồ sơ cá nhân (`/users/me`) và API quản trị (`/admin/users`, phân trang keyset cursor). Template: Simple, 12 tệp `.ts`.

## 1. Vị trí và vai trò

- Đường dẫn: `src/backend/src/modules/users/`
- Template: Simple (phẳng/service-based, 12 tệp `.ts`).
- Sở hữu: collection `users` + `usersessions`.
- Cung cấp: `USER_REPOSITORY_PORT`, `UsersService`, `UserAccessRevocationService`, entity `User` & `UserSession`, `toUserResponse` / `toUserResponses`, `USER_EVENTS` / `USER_OUTBOX_EVENTS`.
- Được dùng bởi: `auth` (qua `AUTH_USER_LOOKUP_PORT`, `AUTH_SESSION_PORT`), `workspaces` và `projects` (tra cứu thành viên), `issues`, `notifications` và `analysis` (tra cứu tùy chọn nhận thông báo), `feedback` (lấy họ tên tác giả qua `findByIds`), `realtime` (xác thực handshake WebSocket và nhận `USER_OUTBOX_EVENTS`).

## 2. Cây thư mục đầy đủ (12 tệp `.ts`)

```text
users/
├── users.controller.ts               # @Controller('users'), 3 route /me + UpdateUserSchema (PHONE_REGEX)
├── admin-users.controller.ts         # @Controller('admin/users'), 2 route chỉ đọc (Roles('admin')) + AdminListUsersQuerySchema
├── users.service.ts                  # UsersService: 17 method quản lý tài khoản, hồ sơ, phiên đăng nhập
├── user-access-revocation.service.ts # Thu hồi quyền realtime tức thì (EVENT_PUBLISHER_PORT + OUTBOX_PORT)
├── users.repository.ts               # Hiện thực USER_REPOSITORY_PORT (User & UserSession, keyset cursor, Google, OTP reset)
├── user.schema.ts                    # UserSchema (email/phone partial unique, password_hash & password_reset_* select:false)
├── user-session.schema.ts            # UserSessionSchema (refresh_token_hash select:false, TTL index expires_at)
├── user.mapper.ts                    # toUserEntity, toUserWithResetSecret, toUserSessionEntity (reconstitute)
├── user.response.ts                  # toUserResponse, toUserResponses (ẩn passwordHash, googleId)
├── users.types.ts                    # Entity User & UserSession, USER_ROLES, USER_STATUSES, chính sách phiên, sự kiện, port
├── users.module.ts                   # Khai báo 2 schema, 2 controller, UsersService, UserAccessRevocationService, port
└── index.ts                          # Public contract của module
```

## 3. Mô hình nghiệp vụ và sự kiện ([`users.types.ts`](./users.types.ts), [`user-access-revocation.service.ts`](./user-access-revocation.service.ts))

- Entity `User`: `User.create()` chuẩn hóa lowercase + trim (`normalizeEmail`), mặc định `role = 'analyst'`, `status = 'active'`, phát `USER_EVENTS.CREATED` (`user.created`); `block()`/`unblock()`/`softDelete()` đổi trạng thái và phát `user.blocked`/`user.unblocked`; `updateProfile()` kiểm tra `MAX_NAME_LENGTH` (50), `MAX_BIO_LENGTH` (500).
- Entity `UserSession`: lưu `refreshTokenHash`, `expiresAt`, `deviceName`, `ipAddress`, `userAgent`, `isRevoked`, `rememberMe`, `lastUsedAt`; hạn phiên theo `SESSION_TTL_DAYS` (7 ngày) hoặc `REMEMBER_ME_SESSION_TTL_DAYS` (30 ngày khi `rememberMe`); `isActive()`, `isExpired()`, `touch()`, `revoke()`, `assertUsable()`.
- Vai trò & trạng thái: `USER_ROLES = ['admin', 'analyst']`, `USER_STATUSES = ['active', 'blocked']`, `canUserLogin()` chỉ cho phép khi không bị `blocked` và `deletedAt === null`.
- Sự kiện & thu hồi truy cập: `USER_EVENTS` (`user.created`, `user.blocked`, `user.unblocked`, `user.removed`) và `USER_OUTBOX_EVENTS` (`USER_BLOCKED`, `USER_REMOVED`). `UserAccessRevocationService` phát sự kiện tức thì qua `EVENT_PUBLISHER_PORT` để đóng socket realtime và ghi bền vững qua `OUTBOX_PORT` (`revoke` best-effort khi khóa; `revokeStrict` trong transaction + `publishImmediateNow` sau commit khi xóa mềm).

## 4. Method của `UsersService` ([`users.service.ts`](./users.service.ts) — 17 method)

| Method | Mô tả |
|---|---|
| `createUser(data)` | Tạo tài khoản mới qua `User.create()` (dùng cho đăng ký, bootstrap), kiểm tra trùng email (`ConflictError`). |
| `createSession(data)` | Tạo phiên đăng nhập mới qua `UserSession.create()` (lưu hash refresh token, hỗ trợ `remember_me`). |
| `updateProfile(userId, data)` | Cập nhật họ tên, avatar, số điện thoại (kiểm tra duy nhất qua `findByPhone`), giới thiệu (`bio`). |
| `updateNotificationPreferences(userId, enabled)` | Bật/tắt tùy chọn nhận thông báo (`notificationsEnabled`). |
| `touchSession(sessionId, lastUsedAt)` | Cập nhật thời điểm hoạt động gần nhất của phiên. |
| `revokeSession(userId, sessionId)` | Thu hồi một phiên đăng nhập thuộc đúng `userId`. |
| `revokeSessionById(sessionId)` | Thu hồi một phiên đăng nhập theo `sessionId`. |
| `revokeAllUserSessions(userId)` | Thu hồi toàn bộ phiên còn hiệu lực (khi khóa tài khoản, đổi/quên mật khẩu). |
| `softDeleteUser(userId)` | Xóa mềm tài khoản + thu hồi toàn bộ phiên + `revokeStrict` trong cùng transaction (`TRANSACTION_PORT`), sau commit đóng socket qua `publishImmediateNow`. |
| `blockUser(userId)` | Khóa tài khoản (`blocked`), gọi `revocation.revoke` đóng socket realtime và `revokeAllUserSessions`. |
| `unblockUser(userId)` | Mở khóa tài khoản về `active` (không tự mở lại socket cũ). |
| `findById(id)` | Tra cứu tài khoản theo `id`. |
| `findByEmail(email, includePassword)` | Tra cứu tài khoản theo email đã chuẩn hóa (`normalizeEmail`). |
| `findPaged(opts)` | Phân trang keyset cursor cho quản trị (`search`, `role`, `status`, `sortBy`, `sortOrder`, `cursor`, `limit`), không dùng `page`/`total`. |
| `findActiveSessions(userId)` | Danh sách các phiên còn hiệu lực của người dùng. |
| `findSessionById(sessionId)` | Tra cứu phiên đăng nhập theo `sessionId`. |
| `findSessionByTokenHash(refreshTokenHash)` | Tra cứu phiên còn hiệu lực theo hash của refresh token. |

## 5. Route đầy đủ (5 route)

| Phương thức | Đường dẫn đầy đủ | Bảo vệ | Mô tả |
|---|---|---|---|
| GET | `/api/v1/users/me` | JWT | Lấy hồ sơ hiện tại, không trả `passwordHash`/`googleId`. |
| PATCH | `/api/v1/users/me` | JWT | Cập nhật họ tên, avatar, điện thoại, bio. |
| DELETE | `/api/v1/users/me` | JWT | Xóa mềm tài khoản. |
| GET | `/api/v1/admin/users` | JWT + `Roles('admin')` | Danh sách hồ sơ, keyset cursor (`cursor`, `sortBy`, `sortOrder`). Có audit log. |
| GET | `/api/v1/admin/users/:id` | JWT + `Roles('admin')` | Chi tiết hồ sơ (chỉ đọc). Có audit log. |

## 6. Bất biến và cấm kỵ

- `email` duy nhất cho các tài khoản chưa xóa mềm (partial unique index, chuẩn hóa lowercase); `phone` duy nhất khi có giá trị.
- `passwordHash`, `googleId` và các trường `password_reset_*` không bao giờ lộ qua API (`toUserResponse` lược bỏ cả ba; `user.schema.ts` chỉ đặt `select: false` cho `password_hash` và `password_reset_*`, không áp cho `google_id`).
- Refresh token chỉ lưu hash; tra cứu bằng `findSessionByTokenHash`.
- Block/soft-delete có hiệu lực ngay: đóng socket realtime tức thì, thu hồi phiên và `auth` kiểm tra `canUserLogin()` mỗi lần đăng nhập và mỗi lần xác thực JWT.
- Module khác chỉ import qua [`index.ts`](./index.ts), không import sâu tệp nội bộ.

## 7. Test liên quan

`test/unit/users/` (entity, session), `test/e2e/users-me.e2e-spec.ts`, `test/e2e/security/authorization.e2e-spec.ts` (CASL).
