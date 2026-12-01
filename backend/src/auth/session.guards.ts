import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { parseCookie } from 'cookie';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { ClsService } from 'nestjs-cls';
import { AbilityFactory } from '#src/authz/ability.factory.js';
import { getRoutePolicy, REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { appConfig } from '#src/config/app-config.js';
import { toAbilityUser } from './auth-account.js';
import { SessionsService } from './sessions.service.js';
import type { AuthSession } from './sessions.service.js';

export const REQUEST_SESSION = 'authSession';
export const AllowTemporaryPassword = Reflector.createDecorator<
  undefined,
  boolean
>({
  transform: () => true,
});

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly abilities: AbilityFactory,
    private readonly cls: ClsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (getRoutePolicy(this.reflector, context) === 'public') return true;

    const request = context.switchToHttp().getRequest<Request>();
    const cookies = parseCookie(request.headers.cookie ?? '');
    const session = await this.sessions.load(
      cookies[this.config.sessionCookieName],
    );
    this.cls.set(REQUEST_SESSION, session);
    this.cls.set(
      REQUEST_ABILITY,
      this.abilities.createForUser(toAbilityUser(session.user)),
    );
    return true;
  }
}

@Injectable()
export class TemporaryPasswordGuard implements CanActivate {
  constructor(
    private readonly cls: ClsService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const session = this.cls.get<AuthSession | undefined>(REQUEST_SESSION);
    if (!session?.user.mustChangePassword) return true;
    if (this.reflector.get(AllowTemporaryPassword, context.getHandler()))
      return true;
    throw new ApiException(403, 'PASSWORD_CHANGE_REQUIRED', {
      message: 'Change your temporary password to continue.',
    });
  }
}

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly cls: ClsService) {}

  canActivate(context: ExecutionContext): boolean {
    const session = this.cls.get<AuthSession | undefined>(REQUEST_SESSION);
    const request = context.switchToHttp().getRequest<Request>();
    if (!session || safeMethods.has(request.method)) return true;

    const header = request.get('X-CSRF-Token');
    if (header !== undefined && sameToken(header, session.csrfToken))
      return true;

    throw new ApiException(403, 'CSRF_TOKEN_INVALID', {
      message: 'The CSRF token is invalid.',
    });
  }
}

function sameToken(actual: string, expected: string): boolean {
  const received = Buffer.from(actual);
  const target = Buffer.from(expected);
  return received.length === target.length && timingSafeEqual(received, target);
}

@Injectable()
export class LoginOriginGuard implements CanActivate {
  constructor(
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.get('Origin') === this.config.origin) return true;
    throw new ApiException(403, 'FORBIDDEN', {
      message: 'The request origin is not allowed.',
    });
  }
}
