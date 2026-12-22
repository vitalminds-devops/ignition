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
  { page: 9007199254740992 },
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

it('returns an empty lookup page with filtered totals for large offsets', async () => {
  const session = await sessionFor('ADMIN');
  const prefix = randomUUID();
  await createLookupValue(prisma, { name: prefix, nameKey: prefix });
  for (const page of [10, 21_474_838, Number.MAX_SAFE_INTEGER]) {
    const response = await http()
      .get(lookups)
      .set(session)
      .query({ q: prefix, page, pageSize: 100 })
      .expect(200);
    expect(response.body).toEqual({
      data: [],
      meta: { page, pageSize: 100, totalItems: 1, totalPages: 1 },
    });
  }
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

it('bounds the normalized lookup name and leaves an unchanged historical key intact', async () => {
  const session = await sessionFor('ADMIN');
  const exact = 'İ'.repeat(50);
  const oversized = exact + 'a';
  const embeddedNull = await http()
    .post(lookups)
    .set(session)
    .send({ type: 'PARTNER', name: 'North\0Yard' })
    .expect(400);
  expect(errorOf(embeddedNull.body).details).toMatchObject([{ field: 'name' }]);
  const failure = await http()
    .post(lookups)
    .set(session)
    .send({ type: 'PARTNER', name: oversized })
    .expect(400);
  expect(errorOf(failure.body).details).toMatchObject([{ field: 'name' }]);
  const created = await http()
    .post(lookups)
    .set(session)
    .send({ type: 'PARTNER', name: exact })
    .expect(201);
  const { id } = dataOf(created.body) as { id: string };
  const url = `${lookups}/${id}`;
  const edit = await http()
    .patch(url)
    .set(session)
    .send({ name: oversized })
    .expect(400);
  expect(errorOf(edit.body).details).toMatchObject([{ field: 'name' }]);
  await prisma.lookupValue.update({ where: { id }, data: { name: oversized } });
  await http()
    .patch(url)
    .set(session)
    .send({ name: oversized, isActive: false })
    .expect(200);
  await expect(
    prisma.lookupValue.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ nameKey: exact.toLowerCase() });
  await http()
    .patch(url)
    .set(session)
    .send({ name: 'x' + exact.slice(1) + 'y' })
    .expect(200);
});

it('compacts a full rank range in database order, including inactive ties', async () => {
  const session = await sessionFor('ADMIN');
  const type = 'CONTAINER';
  const max = 2_147_483_647;
  const fixedAt = new Date('2020-01-01T00:00:00Z');
  const [first, alpha, beta, other] = await Promise.all([
    createLookupValue(prisma, {
      type,
      name: 'First',
      sortOrder: 0,
      updatedAt: fixedAt,
    }),
    createLookupValue(prisma, {
      type,
      name: 'Alpha',
      sortOrder: max,
      updatedAt: fixedAt,
    }),
    createLookupValue(prisma, {
      type,
      name: 'Beta',
      sortOrder: max,
      isActive: false,
      updatedAt: fixedAt,
    }),
    createLookupValue(prisma, {
      type: 'SITE_AREA',
      sortOrder: max,
      updatedAt: fixedAt,
    }),
  ]);
  const listDescending = () =>
    http()
      .get(lookups)
      .set(session)
      .query({ type, sort: 'sortOrder:desc' })
      .expect(200);
  expect(dataOf((await listDescending()).body)).toMatchObject([
    { id: alpha.id },
    { id: beta.id },
    { id: first.id },
  ]);
  const response = await http()
    .post(lookups)
    .set(session)
    .send({ type, name: 'Appended' })
    .expect(201);
  const { id } = dataOf(response.body) as { id: string };
  expect(dataOf(response.body)).toMatchObject({ sortOrder: 3 });
  const ranks = await prisma.lookupValue.findMany({
    where: { type },
    orderBy: { sortOrder: 'asc' },
  });
  expect(ranks.map((row) => [row.id, row.sortOrder])).toEqual([
    [first.id, 0],
    [alpha.id, 1],
    [beta.id, 2],
    [id, 3],
  ]);
  expect(dataOf((await listDescending()).body)).toMatchObject([
    { id },
    { id: beta.id },
    { id: alpha.id },
    { id: first.id },
  ]);
  expect(ranks[0].updatedAt).toEqual(fixedAt);
  expect(ranks[1].updatedAt).not.toEqual(fixedAt);
  expect(ranks[2].updatedAt).not.toEqual(fixedAt);
  await expect(
    prisma.lookupValue.findUniqueOrThrow({ where: { id: other.id } }),
  ).resolves.toMatchObject({ sortOrder: max, updatedAt: fixedAt });
  await expect(
    prisma.auditLog.findFirstOrThrow({
      where: { entityId: id },
    }),
  ).resolves.toMatchObject({
    action: 'lookup.created',
    metadata: { compaction: { type, updatedRows: 2 } },
  });
});

it('applies a full reorder and rejects a stale alphabetical snapshot after a rename', async () => {
  const session = await sessionFor('ADMIN');
  const type = 'VEHICLE_COMPANY';
  const entries = await prisma.lookupValue.createManyAndReturn({
    data: Array.from({ length: 105 }, (_, sortOrder) => ({
      type,
      sortOrder,
      name: `Company ${String(sortOrder)}`,
      nameKey: `company ${String(sortOrder)}`,
    })),
  });
  const next = entries.toSorted((a, b) => b.sortOrder - a.sortOrder);
  const path = `${lookups}/reorder`;
  const snapshot = next.map(({ id, sortOrder, name }) => [id, sortOrder, name]);
  await http()
    .patch(`${lookups}/${next[0].id}`)
    .set(session)
    .send({ name: 'Renamed' })
    .expect(200);
  await http()
    .post(path)
    .set(session)
    .send({ type, order: snapshot })
    .expect(409);
  expect(
    await prisma.auditLog.count({
      where: { entityId: { in: next.map(({ id }) => id) } },
    }),
  ).toBe(1);
  const order = next.map(({ id, sortOrder }) => [id, sortOrder]);
  await http().post(path).set(session).send({ type, order }).expect(200);
  const sorted = await prisma.lookupValue.findMany({
    where: { type },
    orderBy: { sortOrder: 'asc' },
  });
  expect(sorted.map(({ id }) => id)).toEqual(next.map(({ id }) => id));
  expect(
    await prisma.auditLog.count({
      where: {
        action: 'lookup.updated',
        entityId: { in: next.map(({ id }) => id) },
      },
    }),
  ).toBe(105);
});

it('rolls back compaction and audit when the append fails on a duplicate name', async () => {
  const session = await sessionFor('ADMIN');
  const type = 'CONTAINER';
  const original = await createLookupValue(prisma, {
    type,
    sortOrder: 2_147_483_647,
    updatedAt: new Date('2020-01-01T00:00:00Z'),
  });
  const auditCount = await prisma.auditLog.count();
  await http()
    .post(lookups)
    .set(session)
    .send({ type, name: original.name })
    .expect(409);
  expect(
    await prisma.lookupValue.findUnique({ where: { id: original.id } }),
  ).toEqual(original);
  expect(await prisma.auditLog.count()).toBe(auditCount);
});

it('serializes an overflow append and reorder of the same lookup type', async () => {
  const session = await sessionFor('ADMIN');
  const type = 'CONTAINER';
  await Promise.all([
    createLookupValue(prisma, { type, sortOrder: 0 }),
    createLookupValue(prisma, { type, sortOrder: 2_147_483_647 }),
  ]);
  const before = await prisma.lookupValue.findMany({
    where: { type },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
  });
  const desired = before.toReversed();
  const [reorder, append] = await Promise.all([
    http()
      .post(`${lookups}/reorder`)
      .set(session)
      .send({
        type,
        order: desired.map(({ id, sortOrder }) => [id, sortOrder]),
      }),
    http()
      .post(lookups)
      .set(session)
      .send({ type, name: uniqueName() })
      .expect(201),
  ]);
  expect([200, 409]).toContain(reorder.status);
  if (reorder.status === 409)
    expect(errorOf(reorder.body).code).toBe('LOOKUP_ORDER_CHANGED');
  const created = dataOf(append.body) as { id: string };
  const rows = await prisma.lookupValue.findMany({
    where: { type },
    orderBy: { sortOrder: 'asc' },
  });
  const expected = reorder.status === 200 ? desired : before;
  expect(rows.map(({ id, sortOrder }) => [id, sortOrder])).toEqual([
    ...expected.map(({ id }, rank) => [id, rank]),
    [created.id, before.length],
  ]);
  const audits = await prisma.auditLog.findMany({
    where: {
      action: 'lookup.updated',
      entityId: { in: before.map(({ id }) => id) },
    },
    select: { entityId: true },
  });
  expect(audits.map(({ entityId }) => entityId).sort()).toEqual(
    reorder.status === 200
      ? desired
          .filter(({ sortOrder }, index) => sortOrder !== index)
          .map(({ id }) => id)
          .sort()
      : [],
  );
});

it.each(['auto', 'explicit POST', 'explicit PATCH'] as const)(
  'serializes a lookup at the rank limit with a concurrent %s',
  async (mode) => {
    const session = await sessionFor('ADMIN');
    const type = 'CONTAINER';
    const max = 2_147_483_647;
    const orderBy = [
      { sortOrder: 'asc' },
      { name: 'asc' },
      { id: 'asc' },
    ] as const;
    const prefix = uniqueName();
    const automaticName = prefix + ' automatic';
    const competingName = prefix + ' competing';
    const original = await prisma.lookupValue.findMany({ where: { type } });
    const proposedRank = original.length + 12;
    const otherType = await createLookupValue(prisma, {
      type: 'SITE_AREA',
      sortOrder: max,
    });

    async function restoreFixtures() {
      await prisma.$transaction(async (tx) => {
        await tx.lookupValue.deleteMany({
          where: { type, name: { startsWith: prefix } },
        });
        for (const { id, sortOrder, updatedAt } of original)
          await tx.lookupValue.update({
            where: { id },
            data: { sortOrder, updatedAt },
          });
      });
    }

    async function run(
      order: 'automatic first' | 'competing first' | 'overlap',
    ) {
      const target = await createLookupValue(prisma, {
        type,
        name: prefix + ' tied inactive',
        sortOrder: max,
        isActive: false,
      });
      await createLookupValue(prisma, {
        type,
        name: prefix + ' tied active',
        sortOrder: max,
      });
      const auto = () =>
        http()
          .post(lookups)
          .set(session)
          .send({ type, name: automaticName })
          .expect(201);
      const competing = () =>
        mode === 'explicit PATCH'
          ? http()
              .patch(`${lookups}/${target.id}`)
              .set(session)
              .send({ sortOrder: proposedRank })
              .expect(200)
          : http()
              .post(lookups)
              .set(session)
              .send({
                type,
                name: competingName,
                ...(mode === 'explicit POST' && { sortOrder: proposedRank }),
              })
              .expect(201);

      async function race() {
        let requests: Promise<request.Response[]> | undefined;
        try {
          await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('ignition.lookup.order'), hashtext(${type}))`;
            requests = Promise.all([auto(), competing()]);
            void requests.catch(() => {});
            await expect
              .poll(
                async () => {
                  const [locks] = await tx.$queryRaw<{ waiting: number }[]>`
                SELECT count(*)::integer AS waiting
                FROM pg_locks
                WHERE locktype = 'advisory' AND NOT granted AND objsubid = 2
                  AND classid::bigint = (hashtext('ignition.lookup.order')::bigint & 4294967295)
                  AND objid::bigint = (hashtext(${type})::bigint & 4294967295)
              `;
                  return locks.waiting;
                },
                { timeout: 3_000 },
              )
              .toBe(2);
          });
        } catch (error) {
          await requests?.catch(() => {});
          throw error;
        }
        if (!requests)
          throw new Error('The competing requests were never started.');
        return requests;
      }

      try {
        let responses: request.Response[];
        if (order === 'overlap') responses = await race();
        else if (order === 'automatic first')
          responses = [await auto(), await competing()];
        else {
          const first = await competing();
          responses = [await auto(), first];
        }

        const operations = await Promise.all(
          responses.map(async (response) => {
            const record = dataOf(response.body) as {
              id: string;
              sortOrder: number;
            };
            const events = await prisma.auditLog.findMany({
              where: { entityId: record.id },
            });
            expect(events).toHaveLength(1);
            const [event] = events;
            const changes = event.changes as Record<
              string,
              { from: unknown; to: unknown }
            >;
            expect(changes.sortOrder.to).toBe(record.sortOrder);
            return {
              action: event.action,
              before: changes.sortOrder.from,
              after: changes.sortOrder.to,
              compaction: event.metadata,
              rank: record.sortOrder,
            };
          }),
        );
        const rows = await prisma.lookupValue.findMany({
          where: { type },
          orderBy: [...orderBy],
          select: { name: true, sortOrder: true, isActive: true },
        });
        return { rows, operations };
      } finally {
        await restoreFixtures();
      }
    }

    const autoBefore = await run('automatic first');
    const competingBefore = await run('competing first');
    const overlapping = await run('overlap');
    expect([autoBefore, competingBefore]).toContainEqual(overlapping);
    expect(overlapping.operations).toHaveLength(2);
    expect(overlapping.operations[0].action).toBe('lookup.created');
    expect(overlapping.operations[1].action).toBe(
      mode === 'explicit PATCH' ? 'lookup.updated' : 'lookup.created',
    );
    expect(
      overlapping.operations.filter(
        ({ compaction }) => compaction && 'compaction' in Object(compaction),
      ),
    ).toHaveLength(1);
    await expect(
      prisma.lookupValue.findUniqueOrThrow({ where: { id: otherType.id } }),
    ).resolves.toMatchObject({
      sortOrder: max,
      updatedAt: otherType.updatedAt,
    });
  },
);

it('refuses unauthorized, duplicate, mixed-type and oversized reorders before writing', async () => {
  const [admin, viewer] = await Promise.all([
    sessionFor('ADMIN'),
    sessionFor('VIEWER'),
  ]);
  const type = 'CONTAINER';
  const [first, other] = await Promise.all([
    createLookupValue(prisma, { type, sortOrder: 10 }),
    createLookupValue(prisma, { type: 'DEPARTMENT', sortOrder: 20 }),
  ]);
  const path = `${lookups}/reorder`;
  const own = [first.id, first.sortOrder];
  const auditCount = await prisma.auditLog.count();
  await http()
    .post(path)
    .set(viewer)
    .send({ type, order: [own] })
    .expect(403);
  await http()
    .post(path)
    .set(admin)
    .send({ type, order: [own, own] })
    .expect(400);
  await http()
    .post(path)
    .set(admin)
    .send({
      type,
      order: [[other.id, other.sortOrder]],
    })
    .expect(409);
  await http()
    .post(path)
    .set(admin)
    .send({
      type,
      order: Array.from({ length: 8_000 }, () => [
        randomUUID(),
        0,
        'x'.repeat(100),
      ]),
    })
    .expect(413);
  expect(
    await prisma.lookupValue.findUnique({ where: { id: first.id } }),
  ).toEqual(first);
  expect(
    await prisma.lookupValue.findUnique({ where: { id: other.id } }),
  ).toEqual(other);
  expect(await prisma.auditLog.count()).toBe(auditCount);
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
