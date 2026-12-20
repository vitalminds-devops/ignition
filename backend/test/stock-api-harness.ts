import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import request from 'supertest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { CLOCK } from '#src/common/clock.js';
import { configureApp } from '#src/configure-app.js';
import type { UserRole } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { SparePartsService } from '#src/spare-parts/spare-parts.service.js';
import { createUser } from './factories/user.factory.js';
import { dataOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

export const prisma = createPrismaClient(getTestDatabaseUrl());
const origin = 'http://localhost:3000';
const password = 'example-maintenance-test-password';
let app: NestExpressApplication | undefined;
let passwordHash: string;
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
  passwordHash = await hash(password, { type: argon2id });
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

export async function sessionFor(
  role: UserRole = 'MAINTENANCE_OFFICER',
  canApproveJobOrders = false,
) {
  const user = await createUser(prisma, {
    role,
    passwordHash,
    canApproveJobOrders,
  });
  const response = await http()
    .post('/api/v1/auth/login')
    .set('Origin', origin)
    .send({ username: user.username, password })
    .expect(200);
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string') {
    throw new Error('Sign-in response did not include a session cookie.');
  }
  const { csrfToken } = dataOf(response.body) as { csrfToken: string };
  return {
    Cookie: cookies[0].split(';')[0],
    'X-CSRF-Token': csrfToken,
    Origin: origin,
  };
}
