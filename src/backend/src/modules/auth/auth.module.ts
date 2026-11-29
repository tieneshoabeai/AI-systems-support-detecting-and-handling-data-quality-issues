import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { UsersModule } from '../users/users.module';
import {
  AUTH_SESSION_POLICY_PORT,
  AUTH_SESSION_PORT,
  AUTH_TOKEN_ISSUER_PORT,
  AUTH_USER_LOOKUP_PORT,
  PASSWORD_HASHER_PORT,
  GOOGLE_OAUTH_PORT,
} from './auth.types';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { BcryptHasherAdapter } from './bcrypt-hasher.adapter';
import { EnvAuthSessionPolicyAdapter } from './env-auth-session-policy.adapter';
import { JwtIssuerAdapter } from './jwt-issuer.adapter';
import { UsersAuthLookupAdapter } from './users-auth-lookup.adapter';
import { UsersAuthSessionAdapter } from './users-auth-session.adapter';
import { AuthService } from './auth.service';
import { GoogleOAuthAdapter } from './google-oauth.adapter';
import { SecurityAlertService } from './security-alert.service';
import { AdminBootstrapService } from './admin-bootstrap.service';

@Module({
  imports: [
    UsersModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      useFactory: (config: ConfigService) : { secret: string; signOptions: { expiresIn: `${number}${"s" | "m" | "h" | "d"}`; }; } => ({
        secret: config.get<string>('JWT_ACCESS_SECRET') || 'default_jwt_secret',
        signOptions: {
          expiresIn: config.get<string>(
            'JWT_ACCESS_EXPIRATION',
            '15m',
          ) as `${number}${'s' | 'm' | 'h' | 'd'}`,
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SecurityAlertService,
    AdminBootstrapService,
    JwtStrategy,
    BcryptHasherAdapter,
    { provide: PASSWORD_HASHER_PORT, useExisting: BcryptHasherAdapter },
    JwtIssuerAdapter,
    { provide: AUTH_TOKEN_ISSUER_PORT, useExisting: JwtIssuerAdapter },
    UsersAuthLookupAdapter,
    { provide: AUTH_USER_LOOKUP_PORT, useExisting: UsersAuthLookupAdapter },
    UsersAuthSessionAdapter,
    { provide: AUTH_SESSION_PORT, useExisting: UsersAuthSessionAdapter },
    EnvAuthSessionPolicyAdapter,
    { provide: AUTH_SESSION_POLICY_PORT, useExisting: EnvAuthSessionPolicyAdapter },
    GoogleOAuthAdapter,
    { provide: GOOGLE_OAUTH_PORT, useExisting: GoogleOAuthAdapter },
  ],
  exports: [JwtStrategy, PassportModule],
})
export class AuthModule {}
