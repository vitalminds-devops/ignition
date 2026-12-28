import 'reflect-metadata';
import { Controller, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { Public } from '#src/common/route-metadata.js';
import { configureApp } from '#src/configure-app.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { JobRunsService } from '#src/jobs/job-runs.service.js';
import { JobsModule } from '#src/jobs/jobs.module.js';
import { SessionCleanupJob } from '#src/jobs/session-cleanup.job.js';
import { createUser } from './factories/user.factory.js';
import { dataOf } from './response-body.js';

const now = new Date('2026-11-26T19:00:00.000Z');
const runDate = new Date('2026-11-27T00:00:00.000Z');
const cutoff = Date.parse('2026-11-19T19:00:00.000Z');

@Controller('test-jobs')
class JobsFixtureController {
  constructor(private readonly cleanup: SessionCleanupJob) {}

  @Public()
  @Post('cleanup')
  runCleanup() {
    return this.cleanup.run(now);
  }
}

let app: NestExpressApplication;
let prisma: PrismaClient;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule, JobsModule],
    controllers: [JobsFixtureController],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaClient);
});

afterAll(async () => {
  await app.close();
});

it('registers the 03:00 Manila session cleanup cron', () => {
  const cron = app.get(SchedulerRegistry).getCronJob('session-cleanup');
  expect(cron.cronTime.source).toBe('0 0 3 * * *');
  expect(cron.cronTime.timeZone).toBe('Asia/Manila');
});

it('claims parallel HTTP triggers once and deletes only sessions past the cutoff', async () => {
  const user = await createUser(prisma);
  await prisma.session.createMany({
    data: [
      { tokenHash: 'a'.repeat(64), expiresAt: new Date(cutoff - 1) },
      { tokenHash: 'b'.repeat(64), expiresAt: new Date(cutoff) },
      { tokenHash: 'c'.repeat(64), expiresAt: new Date(cutoff + 1) },
      { tokenHash: 'd'.repeat(64), expiresAt: new Date(now.getTime() + 1) },
    ].map((session) => ({
      ...session,
      userId: user.id,
      csrfToken: 'test-fixture',
      lastSeenAt: new Date(cutoff - 86_400_000),
    })),
  });

  const trigger = () =>
    request(app.getHttpServer()).post('/api/v1/test-jobs/cleanup').expect(201);
  const responses = await Promise.all([trigger(), trigger()]);
  expect(responses.map((response) => dataOf(response.body)).sort()).toEqual([
    'DONE',
    'SKIPPED',
  ]);
  await expect(
    prisma.jobRun.findMany({ where: { jobName: 'session-cleanup' } }),
  ).resolves.toMatchObject([{ status: 'DONE', attempts: 1, runDate }]);

  const remaining = await prisma.session.findMany({
    where: { userId: user.id },
    orderBy: { tokenHash: 'asc' },
    select: { tokenHash: true },
  });
  expect(remaining.map(({ tokenHash }) => tokenHash)).toEqual([
    'b'.repeat(64),
    'c'.repeat(64),
    'd'.repeat(64),
  ]);
});

it('retries a failed attempt and records the outcome on the same row', async () => {
  const jobs = app.get(JobRunsService);
  const jobName = 'retry-test';
  await expect(
    jobs.runOnce(jobName, () => Promise.reject(new Error()), now),
  ).resolves.toBe('FAILED');
  await expect(
    prisma.jobRun.findUnique({
      where: { jobName_runDate: { jobName, runDate } },
    }),
  ).resolves.toMatchObject({
    status: 'FAILED',
    attempts: 1,
    lastError: 'Job execution failed.',
  });

  await expect(
    jobs.runOnce(
      jobName,
      () => Promise.resolve('NOTHING_TO_SEND' as const),
      now,
    ),
  ).resolves.toBe('NOTHING_TO_SEND');
  await expect(
    prisma.jobRun.findUnique({
      where: { jobName_runDate: { jobName, runDate } },
    }),
  ).resolves.toMatchObject({
    status: 'NOTHING_TO_SEND',
    attempts: 2,
    lastError: null,
  });
});

describe('an interrupted run (TC-JOB-03)', () => {
  const startedAt = new Date(now.getTime() - 15 * 60_000);
  const rowOf = (jobName: string) => ({
    where: { jobName_runDate: { jobName, runDate } },
  });

  it('is taken over once after 15 minutes, by one of two parallel triggers', async () => {
    const jobs = app.get(JobRunsService);
    const jobName = 'interrupted-test';
    await prisma.jobRun.create({
      data: { jobName, runDate, startedAt, status: 'RUNNING', attempts: 1 },
    });
    const work = vi.fn(() => Promise.resolve('SENT' as const));
    const results = await Promise.all([
      jobs.runOnce(jobName, work, now),
      jobs.runOnce(jobName, work, now),
    ]);
    expect(results.sort()).toEqual(['SENT', 'SKIPPED']);
    expect(work).toHaveBeenCalledTimes(1);
    await expect(
      prisma.jobRun.findUnique(rowOf(jobName)),
    ).resolves.toMatchObject({ status: 'SENT', attempts: 2, startedAt: now });
  });

  it('is left alone while it can still be running', async () => {
    const jobs = app.get(JobRunsService);
    const jobName = 'still-running-test';
    await prisma.jobRun.create({
      data: {
        jobName,
        runDate,
        startedAt: new Date(startedAt.getTime() + 1),
        status: 'RUNNING',
        attempts: 1,
      },
    });
    const work = vi.fn(() => Promise.resolve('SENT' as const));
    await expect(jobs.runOnce(jobName, work, now)).resolves.toBe('SKIPPED');
    expect(work).not.toHaveBeenCalled();
  });

  it("doesn't overwrite the attempt that took over when it finishes late", async () => {
    const jobs = app.get(JobRunsService);
    const jobName = 'late-finish-test';
    let finishSecond = (): void => undefined;
    const second = new Promise<'SENT'>((resolve) => {
      finishSecond = () => { resolve('SENT'); };
    });
    let secondRun: Promise<unknown> = Promise.resolve();
    await jobs.runOnce(
      jobName,
      async () => {
        await new Promise<void>((started) => {
          secondRun = jobs.runOnce(
            jobName,
            () => {
              started();
              return second;
            },
            new Date(now.getTime() + 15 * 60_000),
          );
        });
        throw new Error('The first attempt fails late.');
      },
      now,
    );
    await expect(
      prisma.jobRun.findUnique(rowOf(jobName)),
    ).resolves.toMatchObject({ status: 'RUNNING', attempts: 2 });

    finishSecond();
    await secondRun;
    await expect(
      prisma.jobRun.findUnique(rowOf(jobName)),
    ).resolves.toMatchObject({ status: 'SENT', attempts: 2, lastError: null });
  });
});
