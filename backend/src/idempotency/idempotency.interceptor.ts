import {
  applyDecorators,
  Inject,
  Injectable,
  UseInterceptors,
} from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { catchError, from, mergeMap, of, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import { z } from 'zod';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { ApiException } from '#src/common/api-error.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';

const HEADER = 'idempotency-key';
// Longer than the 7-day offline capture window (BR-39), so a late outbox retry replays.
const TTL_MS = 8 * 24 * 60 * 60 * 1_000;
// Far longer than any request takes, and short enough for the next retry.
const ABANDONED_AFTER_MS = 2 * 60 * 1_000;
const keySchema = z.uuid();

type Claim =
  | { kind: 'new'; id: string }
  | { kind: 'replay'; statusCode: number; body: Prisma.JsonValue };

function inProgress(): ApiException {
  return new ApiException(409, 'IDEMPOTENCY_IN_PROGRESS', {
    message: 'This request is still being saved. Try again in a moment.',
  });
}

/**
 * API conventions: a create sent again with the same `Idempotency-Key` within
 * 8 days gets the first response instead of a duplicate. The key is claimed
 * before the handler runs, so a racing repeat gets 409, and a failure frees it.
 * The response is stored in the same transaction as the record. A claim left
 * without one can be taken over, and its old request can then no longer commit.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const header = request.header(HEADER);
    if (header === undefined) return next.handle();
    const parsed = keySchema.safeParse(header);
    if (!parsed.success) {
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message: 'Some fields are invalid.',
        details: [{ field: 'Idempotency-Key', message: 'Use a UUID.' }],
      });
    }
    const target = {
      userId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
      key: parsed.data,
      method: request.method,
      path: request.baseUrl + request.path,
    };
    return from(this.claim(target)).pipe(
      mergeMap((claim) => {
        if (claim.kind === 'replay') {
          response.status(claim.statusCode);
          return of(claim.body);
        }
        this.audit.setBeforeCommit((tx, value) =>
          this.store(tx, claim.id, response.statusCode, value),
        );
        return next.handle().pipe(
          catchError((error: unknown) =>
            from(this.release(claim.id)).pipe(
              mergeMap(() => throwError(() => error)),
            ),
          ),
        );
      }),
    );
  }

  private async claim(target: {
    userId: string;
    key: string;
    method: string;
    path: string;
  }): Promise<Claim> {
    const now = this.clock();
    // An expired key is free again.
    await this.prisma.idempotencyKey.deleteMany({
      where: {
        userId: target.userId,
        key: target.key,
        expiresAt: { lte: now },
      },
    });
    try {
      const { id } = await this.prisma.idempotencyKey.create({
        data: { ...target, expiresAt: new Date(now.getTime() + TTL_MS) },
        select: { id: true },
      });
      return { kind: 'new', id };
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      )
        throw error;
    }
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { userId_key: { userId: target.userId, key: target.key } },
    });
    if (!existing) return this.claim(target);
    if (existing.method !== target.method || existing.path !== target.path) {
      throw new ApiException(422, 'IDEMPOTENCY_KEY_REUSED', {
        message: 'This Idempotency-Key was already used for another request.',
      });
    }
    if (existing.statusCode === null || existing.responseBody === null) {
      const abandonedBefore = now.getTime() + TTL_MS - ABANDONED_AFTER_MS;
      if (
        existing.statusCode === null &&
        existing.expiresAt.getTime() <= abandonedBefore
      ) {
        // Waits for an old request that is committing, then keeps its result.
        await this.release(existing.id);
        return this.claim(target);
      }
      throw inProgress();
    }
    return {
      kind: 'replay',
      statusCode: existing.statusCode,
      body: existing.responseBody,
    };
  }

  private async store(
    tx: Prisma.TransactionClient,
    id: string,
    statusCode: number,
    value: unknown,
  ): Promise<void> {
    const { count } = await tx.idempotencyKey.updateMany({
      where: { id },
      // Round-trips dates and decimals to the JSON the client received.
      data: {
        statusCode,
        responseBody: JSON.parse(
          JSON.stringify(value ?? null),
        ) as Prisma.InputJsonValue,
      },
    });
    // A retry took this claim over, so saving here would create a duplicate.
    if (count === 0) throw inProgress();
  }

  /** Frees an unfinished claim; one with a stored response stays. */
  private async release(id: string): Promise<void> {
    await this.prisma.idempotencyKey.deleteMany({
      where: { id, statusCode: null },
    });
  }
}

/**
 * Marks a create route as idempotent. List it after `@Audit`, so it wraps the
 * audited transaction, which stores the response with the record.
 */
export function Idempotent(): MethodDecorator {
  return applyDecorators(UseInterceptors(IdempotencyInterceptor));
}

/** Nightly: drops keys past their 8 days. */
export async function purgeExpiredIdempotencyKeys(
  prisma: PrismaClient,
  now: Date,
): Promise<void> {
  await prisma.idempotencyKey.deleteMany({ where: { expiresAt: { lt: now } } });
}
