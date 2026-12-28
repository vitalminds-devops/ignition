import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';
import type { User, UserRole } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { SettingsService } from '#src/settings/settings.service.js';
import { createUser } from './factories/user.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const settings = '/api/v1/settings';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
let app: NestExpressApplication;
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
});

beforeEach(async () => {
  await prisma.systemSettings.deleteMany();
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function http(): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

async function signIn(
  user: User,
): Promise<{ Cookie: string; 'X-CSRF-Token': string }> {
  const response = await http()
    .post('/api/v1/auth/login')
    .set('Origin', origin)
    .send({ username: user.username, password })
    .expect(200);
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Sign-in response did not include a session cookie.');
  const { csrfToken } = dataOf(response.body) as { csrfToken: string };
  return { Cookie: cookies[0].split(';')[0], 'X-CSRF-Token': csrfToken };
}

async function sessionFor(role: UserRole): ReturnType<typeof signIn> {
  return signIn(await createUser(prisma, { role, passwordHash }));
}

it('returns 401 without a session', async () => {
  await http().get(settings).expect(401);
  const response = await http()
    .patch(settings)
    .set('Origin', origin)
    .send({ reminderWindowDays: 10 })
    .expect(401);
  expect(errorOf(response.body).code).toBe('UNAUTHENTICATED');
});

it('returns the defaults without writing when no settings are saved', async () => {
  const session = await sessionFor('ADMIN');
  const response = await http().get(settings).set(session).expect(200);
  expect(dataOf(response.body)).toEqual({
    reminderWindowDays: 30,
    reminderSendTime: '07:00',
    lastReminderRun: null,
  });
  expect(await prisma.systemSettings.count()).toBe(0);
});

it('reads a persisted settings row concurrently for dashboard and compliance', async () => {
  await prisma.systemSettings.create({ data: { reminderWindowDays: 45 } });
  const service = app.get(SettingsService);
  expect(await Promise.all([service.values(), service.values()])).toEqual([
    { reminderWindowDays: 45, reminderSendTime: '07:00' },
    { reminderWindowDays: 45, reminderSendTime: '07:00' },
  ]);
});

it('saves the reminder window and send time and audits the change', async () => {
  const session = await sessionFor('ADMIN');
  const response = await http()
    .patch(settings)
    .set(session)
    .send({ reminderWindowDays: 45, reminderSendTime: '06:30' })
    .expect(200);
  expect(dataOf(response.body)).toEqual({
    reminderWindowDays: 45,
    reminderSendTime: '06:30',
    lastReminderRun: null,
  });
  await http()
    .patch(settings)
    .set(session)
    .send({ reminderWindowDays: 180 })
    .expect(200);
  const fetched = await http().get(settings).set(session).expect(200);
  expect(dataOf(fetched.body)).toMatchObject({
    reminderWindowDays: 180,
    reminderSendTime: '06:30',
  });
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { action: 'settings.updated' },
    orderBy: { createdAt: 'desc' },
  });
  expect(event.changes).toMatchObject({
    reminderWindowDays: { from: 45, to: 180 },
  });
});

it('accepts 18:00, the last send time (TC-13.5)', async () => {
  const session = await sessionFor('ADMIN');
  const response = await http()
    .patch(settings)
    .set(session)
    .send({ reminderSendTime: '18:00' })
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({ reminderSendTime: '18:00' });
});

it('treats a later time saved earlier as 18:00 (TC-13.5)', async () => {
  await prisma.systemSettings.create({ data: { reminderSendTime: '20:00' } });
  const session = await sessionFor('ADMIN');
  const fetched = await http().get(settings).set(session).expect(200);
  expect(dataOf(fetched.body)).toMatchObject({ reminderSendTime: '18:00' });
  const patched = await http()
    .patch(settings)
    .set(session)
    .send({ reminderWindowDays: 60 })
    .expect(200);
  expect(dataOf(patched.body)).toMatchObject({
    reminderWindowDays: 60,
    reminderSendTime: '18:00',
  });
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { action: 'settings.updated' },
    orderBy: { createdAt: 'desc' },
  });
  expect(event.changes).toEqual({ reminderWindowDays: { from: 30, to: 60 } });
});

it.each([
  { reminderWindowDays: 0 },
  { reminderWindowDays: 181 },
  { reminderWindowDays: 1.5 },
  { reminderWindowDays: '30' },
  { reminderSendTime: '07:15' },
  { reminderSendTime: '24:00' },
  { reminderSendTime: '7:00' },
  { reminderSendTime: '18:30' },
  { reminderSendTime: '23:30' },
  { lastReminderRun: null },
])('rejects invalid settings %j', async (body) => {
  const session = await sessionFor('ADMIN');
  const response = await http()
    .patch(settings)
    .set(session)
    .send(body)
    .expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it.each(['FLEET_OFFICER', 'MAINTENANCE_OFFICER', 'VIEWER', 'DRIVER'] as const)(
  'forbids %s from reading or changing settings',
  async (role) => {
    const session = await sessionFor(role);
    await http().get(settings).set(session).expect(403);
    await http()
      .patch(settings)
      .set(session)
      .send({ reminderWindowDays: 10 })
      .expect(403);
  },
);
