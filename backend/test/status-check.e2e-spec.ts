import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { VehicleStatusCheckJob } from '#src/jobs/vehicle-status-check.job.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';

let app: NestExpressApplication;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
});

afterAll(async () => {
  await app.close();
});

it('TC-JOB-02 repairs status drift and logs only changed vehicles', async () => {
  const cron = app.get(SchedulerRegistry).getCronJob('vehicle-status-check');
  expect(cron.cronTime.source).toBe('0 0 2 * * *');
  expect(cron.cronTime.timeZone).toBe('Asia/Manila');
  const prisma = app.get(PrismaClient);
  const drifted = await createCompanyVehicle(prisma, {
    derivedStatus: 'UNDER_REPAIR',
  });
  const unchanged = await createCompanyVehicle(prisma);
  const log = vi.spyOn(PinoLogger.prototype, 'info');
  try {
    const job = app.get(VehicleStatusCheckJob);
    const now = new Date('2026-12-01T18:00:00.000Z');
    expect(await job.run(now)).toBe('DONE');
    expect(await job.run(now)).toBe('SKIPPED');
    const repaired = await prisma.vehicle.findUniqueOrThrow({
      where: { id: drifted.id },
    });
    const stable = await prisma.vehicle.findUniqueOrThrow({
      where: { id: unchanged.id },
    });
    expect(repaired.derivedStatus).toBe('AVAILABLE');
    expect(stable.updatedAt).toEqual(unchanged.updatedAt);
    const audit = await prisma.auditLog.findMany({
      where: { action: 'vehicle.status_drift' },
    });
    expect(audit).toMatchObject([
      {
        actorId: null,
        entityType: 'Vehicle',
        entityId: drifted.id,
        changes: { derivedStatus: { from: 'UNDER_REPAIR', to: 'AVAILABLE' } },
      },
    ]);
    const driftEvents = log.mock.calls.filter(
      ([value]) =>
        value !== null &&
        typeof value === 'object' &&
        'event' in value &&
        value.event === 'vehicle.status_drift',
    );
    expect(driftEvents).toEqual([
      [
        {
          event: 'vehicle.status_drift',
          vehicleId: drifted.id,
          from: 'UNDER_REPAIR',
          to: 'AVAILABLE',
        },
      ],
    ]);
  } finally {
    log.mockRestore();
  }
});
