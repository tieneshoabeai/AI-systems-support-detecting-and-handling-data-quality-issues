/**
 * Public contract của module AUTH.
 *
 * Các module khác chỉ được import qua file này (quy tắc CA8 — cross-module
 * import phải đi qua public contract), không import sâu vào file nội bộ của module.
 */
export {
  AUTH_SESSION_POLICY_PORT,
  AUTH_SESSION_PORT,
  AUTH_TOKEN_ISSUER_PORT,
  AUTH_USER_LOOKUP_PORT,
  PASSWORD_HASHER_PORT,
  type AuthPasswordResetState,
  type AuthSessionPolicyPort,
  type AuthSessionPort,
  type AuthSessionRecord,
  type AuthTokenIssuerPort,
  type AuthTokenPayload,
  type AuthUserCreateInput,
  type AuthUserCreateWithGoogleInput,
  type AuthUserLookup,
  type AuthUserLookupPort,
  type PasswordHasherPort,
  GOOGLE_OAUTH_PORT,
  type GoogleOAuthPort,
  type GoogleProfile,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  isPasswordLengthValid,
  AUTH_EVENTS,
  type AuthEventName,
  type AuthEventPayload,
} from './auth.types';
export { AuthService } from './auth.service';
export { SecurityAlertService } from './security-alert.service';
