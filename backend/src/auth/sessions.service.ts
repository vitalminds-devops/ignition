import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { appConfig } from '#src/config/app-config.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma, UserRole } from '#src/generated/prisma/client.js';
import { accountSelect } from './auth-account.js';
import type { AuthAccount } from './auth-account.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export interface AuthSession {
  id: string;
  csrfToken: string;
  user: AuthAccount;
}

export interface IssuedSession {
  token: string;
  csrfToken: string;
  expiresAt: Date;
}

@Injectable()
export class SessionsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async issue(
    tx: Prisma.TransactionClient,
    user: AuthAccount,
  ): Promise<IssuedSession> {
    const now = new Date();
    const token = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      now.getTime() + this.config.sessionMaxDays * DAY_MS,
    );
    await tx.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        csrfToken,
        expiresAt,
        idleExpiresAt: this.idleExpiry(user.role, now, expiresAt),
        lastSeenAt: now,
      },
      select: { id: true },
    });
    return { token, csrfToken, expiresAt };
  }

  async load(token: string | undefined): Promise<AuthSession> {
    if (!token || !tokenPattern.test(token)) throw new UnauthorizedException();

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        csrfToken: true,
        lastSeenAt: true,
        expiresAt: true,
        idleExpiresAt: true,
        revokedAt: true,
        user: { select: accountSelect },
      },
    });
    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now)
      throw new UnauthorizedException();
    if (!session.user.isActive) {
      await this.revokeUserSessions(this.prisma, session.user.id);
      throw new UnauthorizedException();
    }
    const idleDeadline =
      session.idleExpiresAt ??
      this.idleExpiry(session.user.role, session.lastSeenAt, session.expiresAt);
    if (session.user.role !== 'DRIVER' && idleDeadline && idleDeadline <= now) {
      throw new UnauthorizedException();
    }

    await this.touch(session, now);
    return { id: session.id, csrfToken: session.csrfToken, user: session.user };
  }

  async revoke(id: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async deleteExpiredBefore(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.session.deleteMany({
      where: { expiresAt: { lt: cutoff } },
    });
    return count;
  }

  async revokeUserSessions(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async touch(
    session: Pick<AuthSession, 'id' | 'user'> & { expiresAt: Date },
    now: Date,
  ): Promise<void> {
    const active = { id: session.id, revokedAt: null, expiresAt: { gt: now } };
    const updated = await this.prisma.session.updateMany({
      where: { ...active, lastSeenAt: { lte: now } },
      data: {
        lastSeenAt: now,
        idleExpiresAt: this.idleExpiry(
          session.user.role,
          now,
          session.expiresAt,
        ),
      },
    });
    // A concurrent request may already have advanced lastSeenAt.
    if (
      !updated.count &&
      !(await this.prisma.session.findFirst({
        where: active,
        select: { id: true },
      }))
    ) {
      throw new UnauthorizedException();
    }
  }

  private idleExpiry(
    role: UserRole,
    seenAt: Date,
    expiresAt: Date,
  ): Date | null {
    if (role === 'DRIVER') return null;
    return new Date(
      Math.min(
        expiresAt.getTime(),
        seenAt.getTime() + this.config.sessionIdleHours * HOUR_MS,
      ),
    );
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
