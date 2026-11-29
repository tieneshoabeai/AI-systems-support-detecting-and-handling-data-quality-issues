/**
 * Public contract của module USERS.
 *
 * Các module khác chỉ được import qua file này (quy tắc CA8 — cross-module
 * import phải đi qua public contract), không import sâu vào file nội bộ của module.
 */
export {
  USER_REPOSITORY_PORT,
  type CreateSessionInput,
  type CreateUserInput,
  type CreateUserWithGoogleInput,
  type UpdateProfileInput,
  type PasswordResetState,
  type UserRepositoryPort,
  type UserWithResetSecret,
  USER_EVENTS,
  USER_OUTBOX_EVENTS,
  type UserEventName,
  type UserOutboxEventName,
  User,
  type AuthProvider,
  type UserProps,
  MAX_BIO_LENGTH,
  MAX_NAME_LENGTH,
  UserSession,
  type UserSessionProps,
  USER_ROLES,
  USER_STATUSES,
  canUserLogin,
  isUserBlocked,
  isUserDeleted,
  normalizeEmail,
  type UserRole,
  type UserStatus,
} from './users.types';
export { toUserResponse, toUserResponses, type UserResponse } from './user.response';
export { UsersService } from './users.service';
export {
  UserAccessRevocationService,
  type UserRevocationStatus,
} from './user-access-revocation.service';
