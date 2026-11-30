import { HeaderCountsRegistry } from './header-counts.registry.js';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { CookieOptions, Response } from 'express';
import { ClsService } from 'nestjs-cls';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { AnyUser, Public, REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { appConfig } from '#src/config/app-config.js';
import type { AuthUser } from './auth-account.js';
import {
  changePasswordSchema,
  loginSchema,
  profileSchema,
} from './auth.schemas.js';
import type {
  ChangePasswordInput,
  LoginInput,
  ProfileInput,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import type { MeResponse } from './auth.service.js';
import {
  AllowTemporaryPassword,
  LoginOriginGuard,
  REQUEST_SESSION,
} from './session.guards.js';
import { SessionsService } from './sessions.service.js';
import type { AuthSession, IssuedSession } from './sessions.service.js';

const sessionCookie: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
};

@ApiTags('Auth')
@AnyUser()
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly cls: ClsService,
    private readonly headerCounts: HeaderCountsRegistry,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @UseGuards(LoginOriginGuard, ThrottlerGuard)
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<MeResponse> {
    const { me, session } = await this.auth.login(body);
    this.setCookie(response, session);
    return me;
  }

  @Post('logout')
  @HttpCode(204)
  @AllowTemporaryPassword()
  async logout(@Res({ passthrough: true }) response: Response): Promise<void> {
    await this.sessions.revoke(this.cls.get<AuthSession>(REQUEST_SESSION).id);
    response.clearCookie(this.config.sessionCookieName, sessionCookie);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  @AllowTemporaryPassword()
  async getMe(): Promise<MeResponse> {
    const session = this.cls.get<AuthSession>(REQUEST_SESSION);
    const ability = this.cls.get<AppAbility>(REQUEST_ABILITY);
    const me = await this.auth.getMe(session.user, session.csrfToken, ability);
    if (!ability.can('read', 'Reminder')) return me;
    const expiringItems = await this.headerCounts.expiringItems();
    return { ...me, counts: { ...me.counts, expiringItems } };
  }

  @Patch('profile')
  updateProfile(
    @Body({ schema: profileSchema }) body: ProfileInput,
  ): Promise<AuthUser> {
    const session = this.cls.get<AuthSession>(REQUEST_SESSION);
    return this.auth.updateProfile(session.user, body);
  }

  @Post('password')
  @HttpCode(204)
  @AllowTemporaryPassword()
  async changePassword(
    @Body({ schema: changePasswordSchema }) body: ChangePasswordInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const session = this.cls.get<AuthSession>(REQUEST_SESSION);
    const fresh = await this.auth.changePassword(session, body);
    this.setCookie(response, fresh);
  }

  private setCookie(response: Response, session: IssuedSession): void {
    response.cookie(this.config.sessionCookieName, session.token, {
      ...sessionCookie,
      expires: session.expiresAt,
    });
  }
}
