import { Inject, Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SessionsService } from '#src/auth/sessions.service.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { purgeExpiredIdempotencyKeys } from '#src/idempotency/idempotency.interceptor.js';
import { JOB_TIME_ZONE, JobRunsService } from './job-runs.service.js';

const SESSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;

@Injectable()
export class SessionCleanupJob {
  constructor(
    private readonly runs: JobRunsService,
    private readonly sessions: SessionsService,
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
  ) {}

  @Cron('0 0 3 * * *', { name: 'session-cleanup', timeZone: JOB_TIME_ZONE })
  run(now = new Date()) {
    return this.runs.runOnce(
      'session-cleanup',
      async () => {
        await this.sessions.deleteExpiredBefore(
          new Date(now.getTime() - SESSION_RETENTION_MS),
        );
        await purgeExpiredIdempotencyKeys(this.prisma, now);
        return 'DONE';
      },
      now,
    );
  }
}
