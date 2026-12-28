import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { CLOCK } from '#src/common/clock.js';
import { configureApp } from '#src/configure-app.js';
import type { UserRole } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { SparePartsService } from '#src/spare-parts/spare-parts.service.js';
import { createSession } from './factories/session.factory.js';
import { getTestDatabaseUrl } from './setup-database.js';

export const prisma = createPrismaClient(getTestDatabaseUrl());
const origin = 'http://localhost:3000';
let app: NestExpressApplication | undefined;
let clockNow: Date | undefined;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(CLOCK)
    .useValue(() => clockNow ?? new Date())
    .compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
});

afterEach(() => {
  clockNow = undefined;
});

export function pinClock(now: Date): void {
  clockNow = now;
}

afterAll(async () => {
  await app?.close();
  await prisma.$disconnect();
});

export function http(): ReturnType<typeof request> {
  if (!app) throw new Error('The test application has not started.');
  return request(app.getHttpServer());
}

export function sparePartsService(): SparePartsService {
  if (!app) throw new Error('The test application has not started.');
  return app.get(SparePartsService);
}

/** Issues the session directly, so a spec's tests don't share the sign-in limit. */
export async function sessionFor(
  role: UserRole = 'MAINTENANCE_OFFICER',
  canApproveJobOrders = false,
) {
  if (!app) throw new Error('The test application has not started.');
  const session = await createSession(app, role, canApproveJobOrders);
  return {
    Cookie: session.Cookie,
    'X-CSRF-Token': session['X-CSRF-Token'],
    Origin: origin,
  };
}
