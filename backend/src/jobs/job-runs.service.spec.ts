import type { PinoLogger } from 'nestjs-pino';
import { expect, it, vi } from 'vitest';
import type { PrismaClient } from '#src/generated/prisma/client.js';
import { JobRunsService } from './job-runs.service.js';

it('runs only the trigger that claims the Manila calendar date', async () => {
  const jobRun = {
    findUnique: vi.fn().mockResolvedValue(null),
    createMany: vi
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 }),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const service = new JobRunsService(
    { jobRun } as unknown as PrismaClient,
    { info: vi.fn() } as unknown as PinoLogger,
  );
  const work = vi.fn(() => Promise.resolve('DONE' as const));
  const now = new Date('2026-11-26T19:00:00.000Z');

  const results = await Promise.all([
    service.runOnce('cleanup-test', work, now),
    service.runOnce('cleanup-test', work, now),
  ]);

  expect(results).toEqual(['DONE', 'SKIPPED']);
  expect(work).toHaveBeenCalledTimes(1);
  expect(jobRun.createMany).toHaveBeenCalledWith({
    data: {
      jobName: 'cleanup-test',
      runDate: new Date('2026-11-27T00:00:00.000Z'),
      startedAt: now,
      status: 'RUNNING',
      attempts: 1,
    },
    skipDuplicates: true,
  });
});
