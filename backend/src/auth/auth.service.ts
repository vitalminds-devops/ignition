import { packRules } from '@casl/ability/extra';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';
import { randomBytes } from 'node:crypto';
import { AuditService } from '#src/audit/audit.service.js';
import { AbilityFactory } from '#src/authz/ability.factory.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { ApiException } from '#src/common/api-error.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { approvalQueueWhere } from '#src/job-orders/approval-queue.js';
import { accountSelect, toAbilityUser, toAuthUser } from './auth-account.js';
import type { AuthAccount, AuthUser } from './auth-account.js';
import type {
  ChangePasswordInput,
  LoginInput,
  ProfileInput,
} from './auth.schemas.js';
import { getNewPasswordSchema } from './password.js';
import { SessionsService } from './sessions.service.js';
import type { AuthSession, IssuedSession } from './sessions.service.js';

export interface MeResponse {
  user: AuthUser;
  rules: ReturnType<typeof packRules>;
  csrfToken: string;
  counts: { awaitingMyApproval: number; expiringItems: number };
}

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyHash = '';

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly sessions: SessionsService,
    private readonly abilities: AbilityFactory,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Unknown usernames take the same password-verification path as known ones.
    this.dummyHash = await hash(randomBytes(32), { type: argon2id });
  }

  async login(
    input: LoginInput,
  ): Promise<{ session: IssuedSession; me: MeResponse }> {
    const account = await this.prisma.user.findUnique({
      where: { username: input.username },
      select: {
        id: true,
        isActive: true,
        passwordHash: true,
        driver: { select: { isActive: true } },
      },
    });
    const matches = await verify(
      account?.passwordHash ?? this.dummyHash,
      input.password,
    );
    if (!account || !matches) throw invalidCredentials();
    // AC-25.5: a deactivated driver's login counts as inactive too.
    if (!account.isActive || account.driver?.isActive === false)
      throw inactiveAccount();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: account.id,
          isActive: true,
          OR: [{ driverId: null }, { driver: { isActive: true } }],
          passwordHash: account.passwordHash,
        },
        data: { lastLoginAt: new Date() },
      });
      if (!updated.count) throw invalidCredentials();
      const user = await tx.user.findUniqueOrThrow({
        where: { id: account.id },
        select: accountSelect,
      });
      const session = await this.sessions.issue(tx, user);
      return {
        session,
        me: await this.getMe(user, session.csrfToken, undefined, tx),
      };
    });
  }

  async getMe(
    user: AuthAccount,
    csrfToken: string,
    ability: AppAbility = this.abilities.createForUser(toAbilityUser(user)),
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<MeResponse> {
    const awaitingMyApproval = user.canApproveJobOrders
      ? await tx.jobOrder.count({ where: approvalQueueWhere(user) })
      : 0;
    return {
      user: toAuthUser(user),
      rules: packRules(ability.rules),
      csrfToken,
      counts: { awaitingMyApproval, expiringItems: 0 },
    };
  }

  async updateProfile(
    user: AuthAccount,
    changes: ProfileInput,
  ): Promise<AuthUser> {
    return this.audit.runInTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`;
      const before = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        select: accountSelect,
      });
      const saved = await tx.user.update({
        where: { id: user.id },
        data: changes,
        select: accountSelect,
      });
      const profile = ({
        firstName,
        middleName,
        lastName,
        jobTitle,
      }: AuthAccount) => ({ firstName, middleName, lastName, jobTitle });
      await this.audit.record(tx, {
        action: 'user.profile_updated',
        entityType: 'User',
        entityId: user.id,
        actorId: user.id,
        before: profile(before),
        after: profile(saved),
      });
      return toAuthUser(saved);
    });
  }

  async changePassword(
    session: AuthSession,
    input: ChangePasswordInput,
  ): Promise<IssuedSession> {
    const account = await this.prisma.user.findUniqueOrThrow({
      where: { id: session.user.id },
      select: {
        id: true,
        username: true,
        passwordHash: true,
        mustChangePassword: true,
      },
    });
    if (!(await verify(account.passwordHash, input.currentPassword)))
      throw wrongPassword();

    const validated = getNewPasswordSchema(account.username).safeParse(
      input.newPassword,
    );
    if (!validated.success) {
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message: 'The new password is invalid.',
        details: validated.error.issues.map(({ message }) => ({
          field: 'newPassword',
          message,
        })),
      });
    }
    const passwordHash = await hash(validated.data, { type: argon2id });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: account.id,
          isActive: true,
          passwordHash: account.passwordHash,
        },
        data: { passwordHash, mustChangePassword: false },
      });
      if (!updated.count) throw wrongPassword();
      await this.sessions.revokeUserSessions(tx, account.id);
      const next = await tx.user.findUniqueOrThrow({
        where: { id: account.id },
        select: accountSelect,
      });
      await this.audit.record(tx, {
        action: 'user.password_changed',
        entityType: 'User',
        entityId: account.id,
        actorId: account.id,
        before: { requiresCredentialChange: account.mustChangePassword },
        after: { requiresCredentialChange: false },
      });
      return this.sessions.issue(tx, next);
    });
  }
}

function invalidCredentials(): ApiException {
  return new ApiException(401, 'INVALID_CREDENTIALS', {
    message: 'Invalid username or password',
  });
}

function inactiveAccount(): ApiException {
  return new ApiException(401, 'ACCOUNT_INACTIVE', {
    message: 'Your account is inactive. Contact the administrator.',
  });
}

function wrongPassword(): ApiException {
  return new ApiException(422, 'WRONG_CURRENT_PASSWORD', {
    message: 'Current password is incorrect.',
  });
}
