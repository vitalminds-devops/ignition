import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SessionsService } from '#src/auth/sessions.service.js';
import { JOB_TIME_ZONE, JobRunsService } from './job-runs.service.js';

const SESSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;

@Injectable()
export class SessionCleanupJob {
  constructor(
    private readonly runs: JobRunsService,
    private readonly sessions: SessionsService,
  ) {}

  @Cron('0 0 3 * * *', { name: 'session-cleanup', timeZone: JOB_TIME_ZONE })
  run(now = new Date()) {
    return this.runs.runOnce(
      'session-cleanup',
      async () => {
        await this.sessions.deleteExpiredBefore(
          new Date(now.getTime() - SESSION_RETENTION_MS),
        );
        return 'DONE';
      },
      now,
    );
  }
}
