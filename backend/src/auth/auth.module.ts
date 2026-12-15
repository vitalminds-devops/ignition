import { HeaderCountsRegistry } from './header-counts.registry.js';
import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from '#src/audit/audit.module.js';
import { AuthzModule } from '#src/authz/authz.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { usernameSchema } from './password.js';
import {
  CsrfGuard,
  LoginOriginGuard,
  SessionGuard,
  TemporaryPasswordGuard,
} from './session.guards.js';
import { SessionsService } from './sessions.service.js';

const LOGIN_WINDOW_MS = 15 * 60 * 1_000;

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AuthzModule,
    ThrottlerModule.forRoot([
      { name: 'ip', ttl: LOGIN_WINDOW_MS, limit: 20 },
      {
        name: 'username',
        ttl: LOGIN_WINDOW_MS,
        limit: 5,
        getTracker: getUsername,
      },
    ]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionsService,
    SessionGuard,
    CsrfGuard,
    TemporaryPasswordGuard,
    LoginOriginGuard,
    HeaderCountsRegistry,
  ],
  exports: [
    SessionsService,
    SessionGuard,
    CsrfGuard,
    TemporaryPasswordGuard,
    HeaderCountsRegistry,
  ],
})
export class AuthModule {}

function getUsername({ body }: Record<string, unknown>): string {
  if (typeof body !== 'object' || body === null || !('username' in body))
    return '';
  return usernameSchema.safeParse(body.username).data ?? '';
}
