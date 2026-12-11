import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';
import type { User } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createDriver } from './factories/driver.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const users = '/api/v1/users';
const auth = '/api/v1/auth';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
const temporaryPassword = 'temporary-example-42';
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

function login(username: string, credential = password): request.Test {
  return http()
    .post(`${auth}/login`)
    .set('Origin', origin)
    .send({ username, password: credential });
}

async function signIn(
  user: User,
): Promise<{ Cookie: string; 'X-CSRF-Token': string }> {
  const response = await login(user.username).expect(200);
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Sign-in response did not include a session cookie.');
  const { csrfToken } = dataOf(response.body) as { csrfToken: string };
  return { Cookie: cookies[0].split(';')[0], 'X-CSRF-Token': csrfToken };
}

function http(): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

async function adminSession(): ReturnType<typeof signIn> {
  return signIn(await createUser(prisma, { role: 'ADMIN', passwordHash }));
}

it('lists matching users with stable pagination and compound sorting', async () => {
  const session = await adminSession();
  const prefix = randomUUID();
  await createUser(prisma, {
    username: `${prefix}-a`,
    lastName: 'Alpha',
    canApproveJobOrders: true,
  });
  const expected = await createUser(prisma, {
    username: `${prefix}-b`,
    lastName: 'Alpha',
    canApproveJobOrders: true,
  });
  await createUser(prisma, {
    username: `${prefix}-c`,
    lastName: 'Alpha',
    isActive: false,
  });
  const response = await http()
    .get(users)
    .set(session)
    .query({
      q: prefix.toUpperCase(),
      role: 'VIEWER',
      isActive: 'true',
      canApproveJobOrders: 'true',
      page: 1,
      pageSize: 1,
      sort: 'lastName:asc,username:desc',
    })
    .expect(200);
  expect(response.body).toMatchObject({
    data: [{ id: expected.id, driver: null }],
    meta: { page: 1, pageSize: 1, totalItems: 2, totalPages: 2 },
  });
  const empty = await http()
    .get(users)
    .set(session)
    .query({ q: randomUUID() })
    .expect(200);
  expect(dataOf(empty.body)).toEqual([]);
});

it('fetches one user without credentials and returns 404 for a missing user', async () => {
  const session = await adminSession();
  const target = await createUser(prisma);
  const response = await http()
    .get(`${users}/${target.id}`)
    .set(session)
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    username: target.username,
    driver: null,
  });
  expect(dataOf(response.body)).not.toHaveProperty('passwordHash');
  expect(dataOf(response.body)).not.toHaveProperty('driverId');
  await http().get(`${users}/${randomUUID()}`).set(session).expect(404);
});

it.each([
  { isActive: '1' },
  { unknown: 'x' },
  { sort: 'role:asc' },
  { sort: 'lastName:up' },
])('rejects unsupported list query parameters %j', async (query) => {
  const response = await http()
    .get(users)
    .set(await adminSession())
    .query(query)
    .expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it('rejects an invalid user ID', async () => {
  await http()
    .get(`${users}/not-a-uuid`)
    .set(await adminSession())
    .expect(400);
});

it('returns an empty page for a valid page number beyond the result set', async () => {
  const response = await http()
    .get(users)
    .set(await adminSession())
    .query({ page: Number.MAX_SAFE_INTEGER })
    .expect(200);
  expect(dataOf(response.body)).toEqual([]);
});

it('publishes the Users endpoints in the development Swagger document', async () => {
  const response = await http().get('/api/docs-json').expect(200);
  expect(response.body).toMatchObject({
    paths: {
      '/api/v1/users': { get: {}, post: {} },
      '/api/v1/users/{userId}/reset-password': { post: {} },
    },
  });
});

it.each(nonAdminRoles)('denies both read routes to %s', async (role) => {
  const user = await createUser(prisma, { role, passwordHash });
  const session = await signIn(user);
  await http().get(users).set(session).expect(403);
  await http().get(`${users}/${user.id}`).set(session).expect(403);
});

it('requires sign-in for both read routes', async () => {
  await http().get(users).expect(401);
  await http().get(`${users}/${randomUUID()}`).expect(401);
});

function newAccount(): Record<string, unknown> {
  return {
    username: randomUUID(),
    firstName: 'Example',
    lastName: 'Staff',
    role: 'VIEWER',
    temporaryPassword,
  };
}

it('creates an active user with a normalized username and a forced password change', async () => {
  const session = await adminSession();
  const username = randomUUID();
  const response = await http()
    .post(users)
    .set(session)
    .send({
      ...newAccount(),
      username: username.toUpperCase(),
      driverId: null,
      middleName: null,
    })
    .expect(201);
  expect(dataOf(response.body)).toMatchObject({
    username,
    isActive: true,
    mustChangePassword: true,
    middleName: null,
    driver: null,
  });
  expect(dataOf(response.body)).not.toHaveProperty('temporaryPassword');
  const signedIn = await login(username, temporaryPassword).expect(200);
  expect(dataOf(signedIn.body)).toMatchObject({
    user: { mustChangePassword: true },
  });
});

it('returns the same conflict when creating or renaming to a taken username', async () => {
  const session = await adminSession();
  const taken = await createUser(prisma);
  const target = await createUser(prisma);
  const username = taken.username.toUpperCase();
  const created = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), username })
    .expect(409);
  const renamed = await http()
    .patch(`${users}/${target.id}`)
    .set(session)
    .send({ username })
    .expect(409);
  expect(errorOf(created.body)).toMatchObject({
    code: 'CONFLICT',
    message: 'Username already taken',
  });
  expect(errorOf(renamed.body)).toMatchObject({
    code: 'CONFLICT',
    message: 'Username already taken',
  });
});

it.each([
  { departmentId: randomUUID() },
  { isActive: false },
  { username: 'ab' },
  { username: '\u212Aate' },
  { username: ' padded ' },
  { temporaryPassword: 'too-short' },
  { username: 'fixture-staff', temporaryPassword: '123FIXTURE-STAFF456' },
])('rejects invalid create fields %j', async (fields) => {
  const response = await http()
    .post(users)
    .set(await adminSession())
    .send({ ...newAccount(), ...fields })
    .expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it('changes roles and approvals on an existing session and refuses the Driver role without a link', async () => {
  const session = await adminSession();
  const target = await createUser(prisma, {
    passwordHash,
    middleName: 'Example',
  });
  const targetSession = await signIn(target);
  const url = `${users}/${target.id}`;
  const updated = await http()
    .patch(url)
    .set(session)
    .send({ role: 'FLEET_OFFICER', canApproveJobOrders: true })
    .expect(200);
  expect(dataOf(updated.body)).toMatchObject({
    middleName: 'Example',
    canApproveJobOrders: true,
  });
  const me = await http().get(`${auth}/me`).set(targetSession).expect(200);
  expect(dataOf(me.body)).toMatchObject({
    user: { role: 'FLEET_OFFICER', canApproveJobOrders: true },
  });
  const rejected = await http()
    .patch(url)
    .set(session)
    .send({ role: 'DRIVER', canApproveJobOrders: true })
    .expect(422);
  expect(errorOf(rejected.body).code).toBe('APPROVER_NOT_ALLOWED_FOR_DRIVER');
  const driver = await http()
    .patch(url)
    .set(session)
    .send({ role: 'DRIVER', middleName: null })
    .expect(422);
  expect(errorOf(driver.body).code).toBe('DRIVER_LINK_REQUIRED');
});

it('links a new Driver account to exactly one free driver record (TC-03.3)', async () => {
  const session = await adminSession();
  const driver = await createDriver(prisma, {
    firstName: 'Maria',
    middleName: 'Luna',
    lastName: 'Santos',
  });
  const unlinked = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), role: 'DRIVER' })
    .expect(422);
  expect(errorOf(unlinked.body).code).toBe('DRIVER_LINK_REQUIRED');
  const linked = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), role: 'DRIVER', driverId: driver.id })
    .expect(201);
  expect(dataOf(linked.body)).toMatchObject({
    role: 'DRIVER',
    canApproveJobOrders: false,
    driver: { id: driver.id, name: 'Maria L. Santos' },
  });
  const taken = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), role: 'DRIVER', driverId: driver.id })
    .expect(422);
  expect(errorOf(taken.body).code).toBe('DRIVER_ALREADY_LINKED');
});

it('rejects an unknown or deactivated driver record for a Driver account', async () => {
  const session = await adminSession();
  const unknown = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), role: 'DRIVER', driverId: randomUUID() })
    .expect(400);
  expect(errorOf(unknown.body)).toMatchObject({
    code: 'VALIDATION_FAILED',
    details: [{ field: 'driverId' }],
  });
  const inactive = await createDriver(prisma, { isActive: false });
  const response = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), role: 'DRIVER', driverId: inactive.id })
    .expect(422);
  expect(errorOf(response.body).code).toBe('INACTIVE_REFERENCE');
});

it('reports a link conflict, not a username conflict, when two creates race for one driver', async () => {
  const session = await adminSession();
  const driver = await createDriver(prisma);
  const responses = await Promise.all(
    [newAccount(), newAccount()].map((account) =>
      http()
        .post(users)
        .set(session)
        .send({ ...account, role: 'DRIVER', driverId: driver.id }),
    ),
  );
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 422]);
  const failed = responses.find(({ status }) => status === 422);
  expect(errorOf(failed?.body).code).toBe('DRIVER_ALREADY_LINKED');
});

it('moves a Driver link, keeps a deactivated current link, and clears it on a role change', async () => {
  const session = await adminSession();
  const first = await createDriver(prisma);
  const second = await createDriver(prisma);
  const user = await createUser(prisma, {
    role: 'DRIVER',
    driver: { connect: { id: first.id } },
  });
  const url = `${users}/${user.id}`;
  await http()
    .patch(url)
    .set(session)
    .send({ driverId: second.id })
    .expect(200);
  await prisma.driver.update({
    where: { id: second.id },
    data: { isActive: false },
  });
  const kept = await http()
    .patch(url)
    .set(session)
    .send({ firstName: 'Renamed', driverId: second.id })
    .expect(200);
  expect(dataOf(kept.body)).toMatchObject({ driver: { id: second.id } });
  const cleared = await http()
    .patch(url)
    .set(session)
    .send({ role: 'VIEWER' })
    .expect(200);
  expect(dataOf(cleared.body)).toMatchObject({ role: 'VIEWER', driver: null });
  const relinked = await http()
    .patch(url)
    .set(session)
    .send({ role: 'DRIVER', driverId: first.id })
    .expect(200);
  expect(dataOf(relinked.body)).toMatchObject({ driver: { id: first.id } });
});

it('rejects granting approval to a new Driver account', async () => {
  const response = await http()
    .post(users)
    .set(await adminSession())
    .send({ ...newAccount(), role: 'DRIVER', canApproveJobOrders: true })
    .expect(422);
  expect(errorOf(response.body).code).toBe('APPROVER_NOT_ALLOWED_FOR_DRIVER');
});

it.each(nonAdminRoles)('denies create and update to %s', async (role) => {
  const user = await createUser(prisma, { role, passwordHash });
  const session = await signIn(user);
  await http().post(users).set(session).send(newAccount()).expect(403);
  await http()
    .patch(`${users}/${user.id}`)
    .set(session)
    .send({ firstName: 'Example' })
    .expect(403);
});

it('requires a session and CSRF for create and update', async () => {
  const { Cookie } = await adminSession();
  const target = `${users}/${randomUUID()}`;
  await http().post(users).send(newAccount()).expect(401);
  await http().patch(target).send({}).expect(401);
  await http().post(users).set({ Cookie }).send(newAccount()).expect(403);
  await http().patch(target).set({ Cookie }).send({}).expect(403);
});

it('returns 404 for updating an unknown user', async () => {
  await http()
    .patch(`${users}/${randomUUID()}`)
    .set(await adminSession())
    .send({ firstName: 'Example' })
    .expect(404);
});

it('attributes only the Admin change when a profile write is already in progress', async () => {
  const headers = await adminSession();
  const target = await createUser(prisma);
  const adminUpdate = await prisma.$transaction(async (tx) => {
    const [connection] = await tx.$queryRaw<
      { pid: number }[]
    >`SELECT pg_backend_pid() AS pid`;
    await tx.user.update({
      where: { id: target.id },
      data: { firstName: 'Profile' },
    });
    const pending = http()
      .patch(`${users}/${target.id}`)
      .set(headers)
      .send({ jobTitle: 'Dispatcher' })
      .expect(200)
      .then((response) => response);
    await vi.waitFor(
      async () => {
        const [result] = await prisma.$queryRaw<{ waiting: boolean }[]>`
        SELECT EXISTS (
          SELECT FROM pg_stat_activity AS activity
          WHERE ${connection.pid}::integer = ANY (pg_blocking_pids(activity.pid))
        ) AS waiting
      `;
        expect(result.waiting).toBe(true);
      },
      { timeout: 2_000 },
    );
    return { pending };
  });
  await adminUpdate.pending;
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: target.id, action: 'user.updated' },
  });
  expect(event.changes).toMatchObject({
    jobTitle: { from: null, to: 'Dispatcher' },
  });
  expect(event.changes).not.toHaveProperty('firstName');
});

const userActions = ['activate', 'deactivate', 'reset-password'] as const;

it.each(userActions)(
  'enforces session, CSRF, and target validation for %s',
  async (action) => {
    const admin = await adminSession();
    const url = `${users}/${randomUUID()}/${action}`;
    const body =
      action === 'reset-password' ? { temporaryPassword } : undefined;
    await http().post(url).send(body).expect(401);
    await http().post(url).set('Cookie', admin.Cookie).send(body).expect(403);
    await http().post(url).set(admin).send(body).expect(404);
    await http()
      .post(`${users}/bad-id/${action}`)
      .set(admin)
      .send(body)
      .expect(400);
  },
);

it.each(nonAdminRoles)('denies all user actions to %s', async (role) => {
  const user = await createUser(prisma, { role, passwordHash });
  const session = await signIn(user);
  const url = `${users}/${user.id}`;
  await http().post(`${url}/activate`).set(session).expect(403);
  await http().post(`${url}/deactivate`).set(session).expect(403);
  await http()
    .post(`${url}/reset-password`)
    .set(session)
    .send({ temporaryPassword })
    .expect(403);
});

it('deactivates and reactivates an account without restoring its old sessions', async () => {
  const admin = await adminSession();
  const target = await createUser(prisma, { passwordHash });
  const session = await signIn(target);
  const url = `${users}/${target.id}`;
  const deactivated = await http()
    .post(`${url}/deactivate`)
    .set(admin)
    .expect(200);
  expect(dataOf(deactivated.body)).toMatchObject({
    id: target.id,
    isActive: false,
    firstName: target.firstName,
  });
  await http().post(`${url}/deactivate`).set(admin).expect(200);
  await login(target.username).expect(401);
  const activated = await http().post(`${url}/activate`).set(admin).expect(200);
  expect(dataOf(activated.body)).toMatchObject({
    id: target.id,
    isActive: true,
  });
  await http().post(`${url}/activate`).set(admin).expect(200);
  await http().get(`${auth}/me`).set(session).expect(401);
  await login(target.username).expect(200);
  await http().delete(url).set(admin).expect(404);
});

async function deactivateFixtureAdmins(): Promise<void> {
  await prisma.user.updateMany({
    where: { role: 'ADMIN' },
    data: { isActive: false },
  });
}

it('refuses to remove the only active Admin by deactivation or demotion', async () => {
  await deactivateFixtureAdmins();
  const admin = await createUser(prisma, { role: 'ADMIN', passwordHash });
  const session = await signIn(admin);
  const url = `${users}/${admin.id}`;
  const deactivate = await http()
    .post(`${url}/deactivate`)
    .set(session)
    .expect(422);
  const demote = await http()
    .patch(url)
    .set(session)
    .send({ role: 'VIEWER' })
    .expect(422);
  expect(errorOf(deactivate.body).code).toBe('LAST_ADMIN');
  expect(errorOf(demote.body).code).toBe('LAST_ADMIN');
});

it('keeps one active Admin when a deactivation and demotion run concurrently', async () => {
  await deactivateFixtureAdmins();
  const first = await createUser(prisma, { role: 'ADMIN', passwordHash });
  const second = await createUser(prisma, { role: 'ADMIN', passwordHash });
  const [firstSession, secondSession] = await Promise.all([
    signIn(first),
    signIn(second),
  ]);
  const [deactivate, demote] = await Promise.all([
    http().post(`${users}/${first.id}/deactivate`).set(firstSession),
    http()
      .patch(`${users}/${second.id}`)
      .set(secondSession)
      .send({ role: 'VIEWER' }),
  ]);
  expect([deactivate.status, demote.status].sort()).toEqual([200, 422]);
  expect(
    errorOf(deactivate.status === 422 ? deactivate.body : demote.body).code,
  ).toBe('LAST_ADMIN');
  await expect(
    prisma.user.count({ where: { role: 'ADMIN', isActive: true } }),
  ).resolves.toBe(1);
});

it('resets a password, revokes sessions, and audits the successful change without credentials', async () => {
  const admin = await createUser(prisma, { role: 'ADMIN', passwordHash });
  const adminHeaders = await signIn(admin);
  const target = await createUser(prisma, { passwordHash });
  const targetHeaders = await signIn(target);
  const url = `${users}/${target.id}/reset-password`;
  const rejected = await http()
    .post(url)
    .set(adminHeaders)
    .send({ temporaryPassword: target.username.toUpperCase() })
    .expect(400);
  expect(errorOf(rejected.body).code).toBe('VALIDATION_FAILED');
  await expect(
    prisma.auditLog.count({ where: { entityId: target.id } }),
  ).resolves.toBe(0);
  await http().get(`${auth}/me`).set(targetHeaders).expect(200);
  await login(target.username).expect(200);
  const reset = await http()
    .post(url)
    .set(adminHeaders)
    .set('X-Request-Id', 'reset-case')
    .send({ temporaryPassword })
    .expect(204);
  expect(reset.text).toBe('');
  await http().get(`${auth}/me`).set(targetHeaders).expect(401);
  await login(target.username).expect(401);
  const newLogin = await login(target.username, temporaryPassword).expect(200);
  expect(dataOf(newLogin.body)).toMatchObject({
    user: { mustChangePassword: true },
  });
  const logs = await prisma.auditLog.findMany({
    where: { entityId: target.id },
  });
  expect(logs).toMatchObject([
    { actorId: admin.id, entityId: target.id, requestId: 'reset-case' },
  ]);
  expect(JSON.stringify(logs)).not.toContain(temporaryPassword);
  expect(JSON.stringify(logs)).not.toContain('$argon2');
});

it('limits resets per Admin across targets and leaves another Admin unaffected', async () => {
  const first = await adminSession();
  const second = await adminSession();
  const target = await createUser(prisma);
  const url = `${users}/${target.id}/reset-password`;
  // Invalid payloads avoid hashing while testing the same per-Admin rate limit.
  for (const index of Array.from({ length: 20 }, (_, index) => index)) {
    const targetId = index % 2 === 0 ? target.id : randomUUID();
    await http()
      .post(`${users}/${targetId}/reset-password`)
      .set(first)
      .send({})
      .expect(400);
  }
  const limited = await http()
    .post(url)
    .set(first)
    .send({ temporaryPassword })
    .expect(429);
  expect(errorOf(limited.body).code).toBe('RATE_LIMITED');
  await http().post(url).set(second).send({ temporaryPassword }).expect(204);
});

it('refuses a department of the wrong type or a deactivated one (TC-BR-34)', async () => {
  const session = await adminSession();
  const siteArea = await createLookupValue(prisma, { type: 'SITE_AREA' });
  const inactive = await createLookupValue(prisma, { isActive: false });
  const wrongType = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), departmentId: siteArea.id })
    .expect(422);
  expect(errorOf(wrongType.body)).toMatchObject({
    code: 'LOOKUP_TYPE_MISMATCH',
    details: [{ field: 'departmentId' }],
  });
  const target = await createUser(prisma);
  const deactivated = await http()
    .patch(`${users}/${target.id}`)
    .set(session)
    .send({ departmentId: inactive.id })
    .expect(422);
  expect(errorOf(deactivated.body)).toMatchObject({
    code: 'INACTIVE_REFERENCE',
    details: [{ field: 'departmentId' }],
  });
});

it('keeps a deactivated department on a user and still saves the user (TC-37.1)', async () => {
  const session = await adminSession();
  const department = await createLookupValue(prisma);
  const target = await createUser(prisma, {
    department: { connect: { id: department.id } },
  });
  await prisma.lookupValue.update({
    where: { id: department.id },
    data: { isActive: false },
  });
  const fetched = await http()
    .get(`${users}/${target.id}`)
    .set(session)
    .expect(200);
  expect(dataOf(fetched.body)).toMatchObject({
    department: { id: department.id, name: department.name },
  });
  await http()
    .patch(`${users}/${target.id}`)
    .set(session)
    .send({ departmentId: department.id, jobTitle: 'Dispatcher' })
    .expect(200);
});

it('stores an optional email lowercased and keeps it unique', async () => {
  const session = await adminSession();
  const email = `Person.${randomUUID().slice(0, 8)}@Example.TEST`;
  const created = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), email: '  ' + email + ' ' })
    .expect(201);
  expect(dataOf(created.body)).toMatchObject({ email: email.toLowerCase() });
  const taken = await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), email: email.toUpperCase() })
    .expect(409);
  expect(errorOf(taken.body)).toMatchObject({
    code: 'CONFLICT',
    details: [{ field: 'email' }],
  });
  await http()
    .post(users)
    .set(session)
    .send({ ...newAccount(), email: 'not-an-email' })
    .expect(400);
  const other = await createUser(prisma);
  await http()
    .patch(`${users}/${other.id}`)
    .set(session)
    .send({ email: email.toLowerCase() })
    .expect(409);
  await http()
    .patch(`${users}/${other.id}`)
    .set(session)
    .send({ email: null })
    .expect(200);
});
