import 'reflect-metadata';
import { Controller, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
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
