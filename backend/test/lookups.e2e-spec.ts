import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';
import type { User, UserRole } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const lookups = '/api/v1/lookups';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
const nonAdminRoles = [
  'FLEET_OFFICER',
  'MAINTENANCE_OFFICER',
  'VIEWER',
  'DRIVER',
] as const;
let app: NestExpressApplication;
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
});

beforeEach(async () => {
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

function uniqueName(): string {
  return `Lookup ${randomUUID()}`;
}

it('returns 401 without a session', async () => {
  const response = await http().get(lookups).expect(401);
  expect(errorOf(response.body).code).toBe('UNAUTHENTICATED');
});

it.each(['ADMIN', ...nonAdminRoles] as const)(
  'lets %s list lookups filtered by type, active state, and name',
  async (role) => {
    const session = await sessionFor(role);
    const prefix = randomUUID();
    const second = await createLookupValue(prisma, {
      type: 'SITE_AREA',
      name: `${prefix} b`,
      nameKey: `${prefix} b`,
      sortOrder: 2,
    });
    const first = await createLookupValue(prisma, {
      type: 'SITE_AREA',
      name: `${prefix} a`,
      nameKey: `${prefix} a`,
      sortOrder: 1,
    });
    await createLookupValue(prisma, {
      type: 'SITE_AREA',
      name: `${prefix} c`,
      nameKey: `${prefix} c`,
      isActive: false,
    });
    await createLookupValue(prisma, {
      type: 'DEPARTMENT',
      name: `${prefix} d`,
      nameKey: `${prefix} d`,
    });
    const response = await http()
      .get(lookups)
      .set(session)
      .query({ type: 'SITE_AREA', isActive: 'true', q: prefix.toUpperCase() })
      .expect(200);
    expect(response.body).toEqual({
      data: [
        {
          id: first.id,
          type: 'SITE_AREA',
          name: first.name,
          isActive: true,
          sortOrder: 1,
        },
        {
          id: second.id,
          type: 'SITE_AREA',
          name: second.name,
          isActive: true,
          sortOrder: 2,
        },
      ],
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    });
  },
);

it('sorts by name descending and paginates', async () => {
  const session = await sessionFor('ADMIN');
  const prefix = randomUUID();
  for (const suffix of ['a', 'b', 'c']) {
    await createLookupValue(prisma, {
      name: `${prefix} ${suffix}`,
      nameKey: `${prefix} ${suffix}`,
    });
  }
  const response = await http()
    .get(lookups)
    .set(session)
    .query({ q: prefix, sort: 'name:desc', page: 2, pageSize: 1 })
    .expect(200);
  expect(response.body).toMatchObject({
    data: [{ name: `${prefix} b` }],
    meta: { page: 2, pageSize: 1, totalItems: 3, totalPages: 3 },
  });
});

it.each([
  { pageSize: 101 },
  { type: 'COLOR' },
  { isActive: 'yes' },
  { sort: 'createdAt:asc' },
  { unknown: 'x' },
])('rejects an invalid list query %j', async (query) => {
  const session = await sessionFor('ADMIN');
  const response = await http()
    .get(lookups)
    .set(session)
    .query(query)
    .expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it('creates a trimmed value after the last sortOrder of its type and audits it', async () => {
  const session = await sessionFor('ADMIN');
  const name = uniqueName();
  const highest = await prisma.lookupValue.aggregate({
    where: { type: 'FUEL_STATION' },
    _max: { sortOrder: true },
  });
  const response = await http()
    .post(lookups)
    .set(session)
    .send({ type: 'FUEL_STATION', name: `  ${name}  ` })
    .expect(201);
  const created = dataOf(response.body) as { id: string };
  expect(created).toMatchObject({
    type: 'FUEL_STATION',
    name,
    isActive: true,
    sortOrder: (highest._max.sortOrder ?? -1) + 1,
  });
  const stored = await prisma.lookupValue.findUniqueOrThrow({
    where: { id: created.id },
  });
  expect(stored.nameKey).toBe(name.toLowerCase());
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: created.id, action: 'lookup.created' },
  });
  expect(event.entityType).toBe('LookupValue');
});

it('keeps a sortOrder given on create', async () => {
  const session = await sessionFor('ADMIN');
  const response = await http()
    .post(lookups)
    .set(session)
    .send({ type: 'PARTNER', name: uniqueName(), sortOrder: 7 })
    .expect(201);
  expect(dataOf(response.body)).toMatchObject({ sortOrder: 7 });
});

it('refuses a duplicate name in the same type, ignoring case (TC-37.2)', async () => {
  const session = await sessionFor('ADMIN');
  const existing = await createLookupValue(prisma, { type: 'CONTAINER' });
  const response = await http()
    .post(lookups)
    .set(session)
    .send({ type: 'CONTAINER', name: ` ${existing.name.toUpperCase()} ` })
    .expect(409);
  expect(errorOf(response.body)).toMatchObject({
    code: 'CONFLICT',
    details: [{ field: 'name' }],
  });
});

it('allows the same name in a different type', async () => {
  const session = await sessionFor('ADMIN');
  const existing = await createLookupValue(prisma, { type: 'CONTAINER' });
  await http()
    .post(lookups)
    .set(session)
    .send({ type: 'PARTNER', name: existing.name })
    .expect(201);
});

it('renames, reorders, and deactivates a value and audits the change', async () => {
  const session = await sessionFor('ADMIN');
  const value = await createLookupValue(prisma, { type: 'VEHICLE_CATEGORY' });
  const name = uniqueName();
  const response = await http()
    .patch(`${lookups}/${value.id}`)
    .set(session)
    .send({ name, sortOrder: 4, isActive: false })
    .expect(200);
  expect(dataOf(response.body)).toEqual({
    id: value.id,
    type: 'VEHICLE_CATEGORY',
    name,
    isActive: false,
    sortOrder: 4,
  });
  const stored = await prisma.lookupValue.findUniqueOrThrow({
    where: { id: value.id },
  });
  expect(stored.nameKey).toBe(name.toLowerCase());
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: value.id, action: 'lookup.updated' },
  });
  expect(event.changes).toMatchObject({
    isActive: { from: true, to: false },
  });
});

it('refuses a rename to a name taken in the same type', async () => {
  const session = await sessionFor('ADMIN');
  const taken = await createLookupValue(prisma, { type: 'VEHICLE_COMPANY' });
  const value = await createLookupValue(prisma, { type: 'VEHICLE_COMPANY' });
  const response = await http()
    .patch(`${lookups}/${value.id}`)
    .set(session)
    .send({ name: taken.name.toLowerCase() })
    .expect(409);
  expect(errorOf(response.body)).toMatchObject({
    code: 'CONFLICT',
    details: [{ field: 'name' }],
  });
});

it('returns 404 for an unknown value', async () => {
  const session = await sessionFor('ADMIN');
  await http()
    .patch(`${lookups}/${randomUUID()}`)
    .set(session)
    .send({ sortOrder: 1 })
    .expect(404);
});

it.each([
  { body: { type: 'DEPARTMENT', name: '' } },
  { body: { type: 'DEPARTMENT', name: 'x'.repeat(101) } },
  { body: { type: 'COLOR', name: 'Red' } },
  { body: { name: 'No type' } },
  { body: { type: 'DEPARTMENT', name: 'Extra', isActive: false } },
  { body: { type: 'DEPARTMENT', name: 'Fraction', sortOrder: 1.5 } },
])('rejects an invalid create body $body', async ({ body }) => {
  const session = await sessionFor('ADMIN');
  const response = await http()
    .post(lookups)
    .set(session)
    .send(body)
    .expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it.each([{ type: 'PARTNER' }, { name: '   ' }, { id: randomUUID() }])(
  'rejects an invalid update body %j',
  async (body) => {
    const session = await sessionFor('ADMIN');
    const value = await createLookupValue(prisma);
    const response = await http()
      .patch(`${lookups}/${value.id}`)
      .set(session)
      .send(body)
      .expect(400);
    expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
  },
);

it.each(nonAdminRoles)('forbids %s from changing lookups', async (role) => {
  const session = await sessionFor(role);
  const value = await createLookupValue(prisma);
  await http()
    .post(lookups)
    .set(session)
    .send({ type: 'DEPARTMENT', name: uniqueName() })
    .expect(403);
  await http()
    .patch(`${lookups}/${value.id}`)
    .set(session)
    .send({ isActive: false })
    .expect(403);
});

it('returns 401 for lookup changes without a session', async () => {
  const value = await createLookupValue(prisma);
  const created = await http()
    .post(lookups)
    .set('Origin', origin)
    .send({ type: 'DEPARTMENT', name: uniqueName() })
    .expect(401);
  expect(errorOf(created.body).code).toBe('UNAUTHENTICATED');
  await http()
    .patch(`${lookups}/${value.id}`)
    .set('Origin', origin)
    .send({ isActive: false })
    .expect(401);
});
