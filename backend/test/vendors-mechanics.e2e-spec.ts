import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';
import type { UserRole } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createUser } from './factories/user.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const origin = 'http://localhost:3000';
const password = 'example-maintenance-test-password';
let app: NestExpressApplication | undefined;
let passwordHash: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  passwordHash = await hash(password, { type: argon2id });
});

afterAll(async () => {
  await app?.close();
  await prisma.$disconnect();
});

function http(): ReturnType<typeof request> {
  if (!app) throw new Error('The test application has not started.');
  return request(app.getHttpServer());
}

async function sessionFor(role: UserRole = 'MAINTENANCE_OFFICER') {
  const user = await createUser(prisma, { role, passwordHash });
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

it('creates a vendor with a generated code', async () => {
  const response = await http()
    .post('/api/v1/vendors')
    .set(await sessionFor())
    .send({ name: 'Example Parts Supply' })
    .expect(201);
  expect(dataOf(response.body)).toMatchObject({
    name: 'Example Parts Supply',
    isActive: true,
  });
  expect((dataOf(response.body) as { code: string }).code).toMatch(
    /^V-\d{4,}$/,
  );
});

it('creates a mechanic and returns the contact number in E.164', async () => {
  const response = await http()
    .post('/api/v1/mechanics')
    .set(await sessionFor())
    .send({
      firstName: 'Test',
      lastName: 'Mechanic',
      contactNumber: '09171234567',
    })
    .expect(201);
  expect(dataOf(response.body)).toMatchObject({
    firstName: 'Test',
    lastName: 'Mechanic',
    contactNumber: '+639171234567',
    isActive: true,
  });
});

const resources = [
  {
    resource: 'vendors',
    entity: 'Vendor',
    payload: (name: string) => ({ name }),
  },
  {
    resource: 'mechanics',
    entity: 'Mechanic',
    payload: (name: string) => ({ firstName: 'Test', lastName: name }),
  },
] as const;

it('publishes both resources in development Swagger', async () => {
  const response = await http().get('/api/docs-json').expect(200);
  expect(response.body).toMatchObject({
    paths: {
      '/api/v1/vendors': { get: {}, post: {} },
      '/api/v1/vendors/{vendorId}': { get: {}, patch: {} },
      '/api/v1/mechanics': { get: {}, post: {} },
      '/api/v1/mechanics/{mechanicId}': { get: {}, patch: {} },
    },
  });
});

it.each(resources)(
  '$resource enforces access on all four endpoints',
  async ({ resource, payload }) => {
    const path = `/api/v1/${resource}`;
    const item = `${path}/${randomUUID()}`;
    const input = payload(randomUUID());
    const operations = [
      () => http().get(path),
      () => http().get(item),
      () => http().post(path).send(input),
      () => http().patch(item).send({ isActive: false }),
    ];
    const viewer = await sessionFor('VIEWER');
    const fleet = await sessionFor('FLEET_OFFICER');
    for (const [index, operation] of operations.entries()) {
      await operation().expect(401);
      await operation().set(fleet).expect(403);
      await operation().set(viewer).expect([200, 404, 403, 403][index]);
    }
  },
);

it.each(resources)(
  '$resource validates inputs and handles missing records',
  async ({ resource, payload }) => {
    const path = `/api/v1/${resource}`;
    const missing = `${path}/${randomUUID()}`;
    const session = await sessionFor();
    await http().get(path).set(session).query({ isActive: 'yes' }).expect(400);
    await http().get(path).set(session).query({ pageSize: 101 }).expect(400);
    await http()
      .get(path)
      .set(session)
      .query({ sort: 'unsupported:asc' })
      .expect(400);
    await http().post(path).set(session).send({}).expect(400);
    await http()
      .post(path)
      .set({ Cookie: session.Cookie, Origin: origin })
      .send(payload(randomUUID()))
      .expect(403);
    await http().get(`${path}/invalid-id`).set(session).expect(400);
    await http()
      .patch(`${path}/invalid-id`)
      .set(session)
      .send({ isActive: false })
      .expect(400);
    await http()
      .patch(missing)
      .set(session)
      .send({ contactNumber: '1234' })
      .expect(400);
    await http().get(missing).set(session).expect(404);
    await http()
      .patch(missing)
      .set(session)
      .send({ isActive: false })
      .expect(404);
  },
);

it.each(resources)(
  '$resource supports paginated search and keeps deactivated records accessible',
  async ({ resource, entity, payload }) => {
    const path = `/api/v1/${resource}`;
    const session = await sessionFor('ADMIN');
    const prefix = randomUUID();
    const second = await http()
      .post(path)
      .set(session)
      .send(payload(`${prefix} b`))
      .expect(201);
    const first = await http()
      .post(path)
      .set(session)
      .send(payload(`${prefix} a`))
      .expect(201);
    const { id } = dataOf(first.body) as { id: string };
    const item = `${path}/${id}`;
    const sorted = await http()
      .get(path)
      .set(session)
      .query({ q: prefix.toUpperCase(), pageSize: 1 })
      .expect(200);
    expect(dataOf(sorted.body)).toEqual([dataOf(first.body)]);
    const descending = await http()
      .get(path)
      .set(session)
      .query({
        q: prefix,
        pageSize: 1,
        sort: resource === 'vendors' ? 'name:desc' : 'lastName:desc',
      })
      .expect(200);
    expect(dataOf(descending.body)).toEqual([dataOf(second.body)]);

    await http().patch(item).set(session).send({ isActive: false }).expect(200);
    const active = await http()
      .get(path)
      .set(session)
      .query({ q: prefix, isActive: true })
      .expect(200);
    expect(dataOf(active.body)).toEqual([dataOf(second.body)]);
    const detail = await http().get(item).set(session).expect(200);
    expect(dataOf(detail.body)).toMatchObject({ id, isActive: false });
    await http().delete(item).set(session).expect(404);
    const reactivated = await http()
      .patch(item)
      .set(session)
      .send({ isActive: true })
      .expect(200);
    expect(dataOf(reactivated.body)).toMatchObject({ id, isActive: true });
    expect(
      await prisma.auditLog.count({
        where: { entityType: entity, entityId: id },
      }),
    ).toBe(3);
  },
);

it('allows unchanged vendor names and rejects competing names with a field error', async () => {
  const path = '/api/v1/vendors';
  const session = await sessionFor();
  const name = randomUUID();
  const [a, b] = await Promise.all([
    http().post(path).set(session).send({ name }),
    http()
      .post(path)
      .set(session)
      .send({ name: ` ${name.toUpperCase()} ` }),
  ]);
  expect([a.status, b.status].sort()).toEqual([201, 409]);
  const created = a.status === 201 ? a : b;
  const conflict = a.status === 409 ? a : b;
  expect(errorOf(conflict.body)).toMatchObject({
    code: 'CONFLICT',
    details: [{ field: 'name' }],
  });
  const saved = dataOf(created.body) as {
    id: string;
    name: string;
    code: string;
  };
  expect(saved).not.toHaveProperty('nameKey');
  const unchanged = await http()
    .patch(`${path}/${saved.id}`)
    .set(session)
    .send({ name: saved.name })
    .expect(200);
  expect(dataOf(unchanged.body)).toMatchObject({
    id: saved.id,
    name: saved.name,
    code: saved.code,
  });
  expect(
    typeof (dataOf(unchanged.body) as { updatedAt: string }).updatedAt,
  ).toBe('string');
  const other = await http()
    .post(path)
    .set(session)
    .send({ name: randomUUID() })
    .expect(201);
  const newVendor = dataOf(other.body) as { id: string; code: string };
  expect(newVendor.code).not.toBe(saved.code);
  await http()
    .patch(`${path}/${newVendor.id}`)
    .set(session)
    .send({ name })
    .expect(409);
});

it('bounds the normalized vendor name and leaves an unchanged historical key intact', async () => {
  const path = '/api/v1/vendors';
  const session = await sessionFor();
  const exact = 'İ'.repeat(75);
  const oversized = exact + 'a';
  const failure = await http()
    .post(path)
    .set(session)
    .send({ name: oversized })
    .expect(400);
  expect(errorOf(failure.body).details).toMatchObject([{ field: 'name' }]);
  const created = await http()
    .post(path)
    .set(session)
    .send({ name: exact })
    .expect(201);
  const { id } = dataOf(created.body) as { id: string };
  const url = `${path}/${id}`;
  const edit = await http()
    .patch(url)
    .set(session)
    .send({ name: oversized })
    .expect(400);
  expect(errorOf(edit.body).details).toMatchObject([{ field: 'name' }]);
  await prisma.vendor.update({ where: { id }, data: { name: oversized } });
  await http()
    .patch(url)
    .set(session)
    .send({ name: oversized, address: 'Manila' })
    .expect(200);
  await expect(
    prisma.vendor.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ nameKey: exact.toLowerCase() });
  await http()
    .patch(url)
    .set(session)
    .send({ name: 'x' + exact.slice(1) + 'y' })
    .expect(200);
});

it('reports embedded nulls on the vendor name and preserves ordinary line breaks', async () => {
  const session = await sessionFor();
  const path = '/api/v1/vendors';
  const failure = await http()
    .post(path)
    .set(session)
    .send({ name: 'Example\0Vendor' })
    .expect(400);
  expect(errorOf(failure.body).details).toMatchObject([{ field: 'name' }]);
  const result = await http()
    .post(path)
    .set(session)
    .send({ name: randomUUID(), address: 'Street\nManila' })
    .expect(201);
  expect(dataOf(result.body)).toMatchObject({ address: 'Street\nManila' });
});

it('allows mechanics with the same name and clears nullable fields', async () => {
  const session = await sessionFor();
  const path = '/api/v1/mechanics';
  const input = {
    firstName: 'Example',
    lastName: randomUUID(),
    middleName: 'Test',
    address: 'Example address',
  };
  await http().post(path).set(session).send(input).expect(201);
  const response = await http().post(path).set(session).send(input).expect(201);
  const { id } = dataOf(response.body) as { id: string };
  const cleared = await http()
    .patch(`${path}/${id}`)
    .set(session)
    .send({ middleName: null, address: null })
    .expect(200);
  expect(dataOf(cleared.body)).toMatchObject({
    middleName: null,
    address: null,
  });
});
