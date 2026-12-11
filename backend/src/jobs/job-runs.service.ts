import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { JobRunStatus } from '#src/generated/prisma/client.js';

export const JOB_TIME_ZONE = 'Asia/Manila';
const calendarDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: JOB_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
type CompletedStatus = Exclude<JobRunStatus, 'RUNNING' | 'FAILED'>;

@Injectable()
export class JobRunsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly logger: PinoLogger,
  ) {}

  async runOnce(
    jobName: string,
    work: () => Promise<CompletedStatus>,
    now = new Date(),
  ): Promise<CompletedStatus | 'FAILED' | 'SKIPPED'> {
    const runDate = new Date(calendarDate.format(now) + 'T00:00:00.000Z');
    const key = { jobName, runDate };
    const started = { status: 'RUNNING' as const, startedAt: now };
    const existing = await this.prisma.jobRun.findUnique({
      where: { jobName_runDate: key },
      select: { status: true, attempts: true },
    });
    if (existing && existing.status !== 'FAILED') return 'SKIPPED';

    // The unique key claims the first attempt. A retry claims only the failed
    // attempt it observed, even if another retry has already failed again.
    const claim = existing
      ? await this.prisma.jobRun.updateMany({
          where: { ...key, status: 'FAILED', attempts: existing.attempts },
          data: {
            ...started,
            attempts: { increment: 1 },
            finishedAt: null,
            lastError: null,
          },
        })
      : await this.prisma.jobRun.createMany({
          data: { ...key, ...started, attempts: 1 },
          skipDuplicates: true,
        });
    if (!claim.count) return 'SKIPPED';

    const context = { jobName, runDate, requestId: randomUUID() };
    this.logger.info({ ...context, event: 'job.started' });
    let status: CompletedStatus | 'FAILED';
    try {
      status = await work();
    } catch {
      status = 'FAILED';
    }
    await this.prisma.jobRun.update({
      where: { jobName_runDate: key },
      data: {
        status,
        finishedAt: new Date(),
        lastError: status === 'FAILED' ? 'Job execution failed.' : null,
      },
      select: { id: true },
    });
    const result = { ...context, event: 'job.finished', status };
    if (status === 'FAILED') this.logger.error(result);
    else this.logger.info(result);
    return status;
  }

  /** The most recent run of a job, for status pages; null before the first run. */
  async latest(jobName: string): Promise<{
    runDate: string;
    status: JobRunStatus;
    attempts: number;
    lastError: string | null;
    finishedAt: Date | null;
  } | null> {
    const run = await this.prisma.jobRun.findFirst({
      where: { jobName },
      orderBy: { runDate: 'desc' },
      select: {
        runDate: true,
        status: true,
        attempts: true,
        lastError: true,
        finishedAt: true,
      },
    });
    return run && { ...run, runDate: run.runDate.toISOString().slice(0, 10) };
  }
}
