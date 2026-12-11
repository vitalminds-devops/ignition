import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { createHash } from 'node:crypto';
import request from 'supertest';
import type { Response } from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';
import type { User } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createDriver } from './factories/driver.factory.js';
import { createUser } from './factories/user.factory.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const origin = 'http://localhost:3000';
const root = '/api/v1/auth';
const loginPassword = 'test-credential-correct-1';
const nextPassword = 'fresh-example-credential-2';
const dayMs = 86_400_000;

interface MeData {
  csrfToken: string;
  rules: unknown[];
  user: { role: string; mustChangePassword: boolean };
}
const meOf = (body: unknown): MeData => (body as { data: MeData }).data;

let app: NestExpressApplication;
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hash(loginPassword, { type: argon2id });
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

describe('Auth HTTP contract', () => {
  it('returns the linked driver and current assigned vehicle, and lets the Driver read only that vehicle (AC-03.3)', async () => {
    const [driver, admin, assigned, other] = await Promise.all([
      createDriver(prisma),
      createUser(prisma, { role: 'ADMIN' }),
      createCompanyVehicle(prisma),
      createCompanyVehicle(prisma),
    ]);
    const user = await createUser(prisma, {
      role: 'DRIVER',
      passwordHash,
      driver: { connect: { id: driver.id } },
    });
    await prisma.assignment.create({
      data: {
        driverId: driver.id,
        vehicleId: other.id,
        startedAt: new Date(Date.now() - 2 * dayMs),
        startedById: admin.id,
        endedAt: new Date(Date.now() - dayMs),
        endedById: admin.id,
      },
    });
    await prisma.assignment.create({
      data: {
        driverId: driver.id,
        vehicleId: assigned.id,
        startedAt: new Date(Date.now() - dayMs),
        startedById: admin.id,
      },
    });
    const { cookie } = await signIn(user);

    const me = await request(app.getHttpServer())
      .get(`${root}/me`)
      .set('Cookie', cookie)
      .expect(200);
    expect(meOf(me.body).user).toMatchObject({
      driverId: driver.id,
      assignedVehicleId: assigned.id,
    });
    await request(app.getHttpServer())
      .get(`/api/v1/vehicles/${assigned.id}`)
      .set('Cookie', cookie)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/vehicles/${other.id}`)
      .set('Cookie', cookie)
      .expect(404);
  });

  it.each(['ADMIN', 'DRIVER'] as const)(
    'signs in as %s and returns the role and packed rules (TC-01.1)',
    async (role) => {
      const user = await createUser(prisma, { role, passwordHash });
      const response = await login(user.username.toUpperCase()).expect(200);
      expect(dataOf(response.body)).toMatchObject({
        user: { id: user.id, role, assignedVehicleId: null },
        csrfToken: expect.any(String) as string,
        counts: { awaitingMyApproval: 0, expiringItems: 0 },
      });
      expect(meOf(response.body).rules.length).toBeGreaterThan(0);
      expect(meOf(response.body).user).not.toHaveProperty('passwordHash');

      const cookie = getSetCookie(response);
      expect(cookie).toContain('ignition_session=');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/');

      const session = await prisma.session.findFirstOrThrow({
        where: { userId: user.id },
      });
      const raw = getCookie(response).split('=')[1];
      expect(Buffer.from(raw, 'base64url')).toHaveLength(32);
      expect(session.tokenHash).toBe(
        createHash('sha256').update(raw).digest('hex'),
      );
      expect(session.expiresAt.getTime() - session.lastSeenAt.getTime()).toBe(
        7 * dayMs,
      );
      expect(session.idleExpiresAt?.getTime()).toBe(
        role === 'DRIVER'
          ? undefined
          : session.lastSeenAt.getTime() + dayMs / 2,
      );
    },
  );

  it('returns the same response for an unknown username and wrong password (TC-01.2)', async () => {
    const user = await createUser(prisma, { passwordHash });
    const unknown = await login('unknown-fixture-user')
      .set('X-Request-Id', 'same-case')
      .expect(401);
    const wrong = await login(user.username, 'invalid-secret-fixture')
      .set('X-Request-Id', 'same-case')
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(errorOf(wrong.body)).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid username or password',
    });
  });

  it('refuses sign-in for an inactive account (TC-01.3)', async () => {
    const user = await createUser(prisma, { passwordHash, isActive: false });
    const response = await login(user.username).expect(401);
    expect(errorOf(response.body)).toMatchObject({
      code: 'ACCOUNT_INACTIVE',
      message: 'Your account is inactive. Contact the administrator.',
    });
  });

  it('reloads the current role and invalidates sessions for a deactivated account (TC-01.4)', async () => {
    const user = await createUser(prisma, { passwordHash });
    const cookie = getCookie(await login(user.username).expect(200));
    await prisma.user.update({
      where: { id: user.id },
      data: { role: 'FLEET_OFFICER' },
    });
    const current = await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', cookie)
      .expect(200);
    expect(meOf(current.body).user.role).toBe('FLEET_OFFICER');

    await prisma.user.update({
      where: { id: user.id },
      data: { isActive: false },
    });
    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', cookie)
      .expect(401);
    expect(
      await prisma.session.count({
        where: { userId: user.id, revokedAt: null },
      }),
    ).toBe(0);
  });

  it('blocks a sixth attempt for the same normalized username (TC-01.5)', async () => {
    await expectFailures([
      'rate-fixture',
      'rate-fixture',
      'rate-fixture',
      'rate-fixture',
      'rate-fixture',
    ]);
    const response = await login(' RATE-FIXTURE ').expect(429);
    expect(errorOf(response.body).code).toBe('RATE_LIMITED');
  }, 30_000);

  it('blocks a twenty-first attempt from the same address (TC-01.5)', async () => {
    await expectFailures(
      Array.from(
        { length: 20 },
        (_, index) => `unknown-rate-fixture-${String(index)}`,
      ),
    );
    const response = await login('unknown-rate-fixture-last').expect(429);
    expect(errorOf(response.body).code).toBe('RATE_LIMITED');
  }, 30_000);

  it('updates the signed-in account profile (TC-02.1)', async () => {
    const user = await createUser(prisma, { passwordHash });
    const { cookie, csrfToken } = await signIn(user);
    const response = await request(app.getHttpServer())
      .patch(root + '/profile')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrfToken)
      .send({
        firstName: 'Fixture',
        middleName: null,
        lastName: 'Updated',
        jobTitle: 'Operator',
      })
      .expect(200);
    expect(dataOf(response.body)).toMatchObject({
      id: user.id,
      firstName: 'Fixture',
      lastName: 'Updated',
      jobTitle: 'Operator',
    });
    const saved = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(saved.lastName).toBe('Updated');
  });

  it('refuses a wrong current password (TC-02.2)', async () => {
    const user = await createUser(prisma, { passwordHash });
    const { cookie, csrfToken } = await signIn(user);
    const response = await changePassword(
      cookie,
      csrfToken,
      'incorrect-current-password',
      nextPassword,
    ).expect(422);
    expect(errorOf(response.body).code).toBe('WRONG_CURRENT_PASSWORD');
  });

  it('refuses a new password that contains the username (TC-02.2)', async () => {
    const user = await createUser(prisma, { passwordHash });
    const { cookie, csrfToken } = await signIn(user);
    const response = await changePassword(
      cookie,
      csrfToken,
      loginPassword,
      'prefix-' + user.username,
    ).expect(400);
    expect(errorOf(response.body).details).toEqual([
      {
        field: 'newPassword',
        message: 'Password must not contain the username.',
      },
    ]);
  });

  it('allows the temporary-password flow and rotates every previous session (TC-02.3, TC-MUST-01)', async () => {
    const user = await createUser(prisma, {
      passwordHash,
      mustChangePassword: true,
    });
    const first = await signIn(user);
    const second = await signIn(user);
    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', first.cookie)
      .expect(200);
    const blocked = await request(app.getHttpServer())
      .patch(root + '/profile')
      .set('Cookie', first.cookie)
      .set('X-CSRF-Token', first.csrfToken)
      .send({ firstName: 'Fixture' })
      .expect(403);
    expect(errorOf(blocked.body).code).toBe('PASSWORD_CHANGE_REQUIRED');
    const changed = await changePassword(
      first.cookie,
      first.csrfToken,
      loginPassword,
      nextPassword,
    ).expect(204);
    const newCookie = getCookie(changed);
    expect(newCookie).not.toBe(first.cookie);
    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', first.cookie)
      .expect(401);
    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', second.cookie)
      .expect(401);
    const fresh = await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', newCookie)
      .expect(200);
    expect(meOf(fresh.body).user.mustChangePassword).toBe(false);
    expect(meOf(fresh.body).csrfToken).not.toBe(first.csrfToken);
    await login(user.username, nextPassword).expect(200);
  });

  it('expires idle office sessions and enforces the absolute lifetime (TC-SESS-01)', async () => {
    const office = await createUser(prisma, { role: 'VIEWER', passwordHash });
    const driver = await createUser(prisma, { role: 'DRIVER', passwordHash });
    const officeSession = await signIn(office);
    const driverSession = await signIn(driver);
    const lastDay = new Date(Date.now() - dayMs);

    await prisma.session.updateMany({
      where: { userId: office.id },
      data: { idleExpiresAt: lastDay, lastSeenAt: lastDay },
    });
    await prisma.session.updateMany({
      where: { userId: driver.id },
      data: { lastSeenAt: lastDay },
    });

    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', officeSession.cookie)
      .expect(401);
    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', driverSession.cookie)
      .expect(200);

    await prisma.session.updateMany({
      where: { userId: driver.id },
      data: { expiresAt: lastDay },
    });
    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', driverSession.cookie)
      .expect(401);
  });

  it('clears the cookie and revokes the session at logout (TC-SESS-01)', async () => {
    const user = await createUser(prisma, {
      passwordHash,
      mustChangePassword: true,
    });
    const { cookie, csrfToken } = await signIn(user);
    const response = await request(app.getHttpServer())
      .post(root + '/logout')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrfToken)
      .expect(204);
    expect(getCookie(response)).toBe('ignition_session=');
    await request(app.getHttpServer())
      .get(root + '/me')
      .set('Cookie', cookie)
      .expect(401);
  });

  it('denies login without the exact Origin and mutations without valid CSRF (TC-CSRF-01)', async () => {
    const user = await createUser(prisma, { passwordHash });
    await request(app.getHttpServer())
      .post(root + '/login')
      .send({ username: user.username, password: loginPassword })
      .expect(403);
    await login(user.username).set('Origin', 'https://other.test').expect(403);

    const { cookie } = await signIn(user);
    const unprotected = request(app.getHttpServer())
      .patch(root + '/profile')
      .set('Cookie', cookie);
    const missing = await unprotected
      .send({ firstName: 'Fixture' })
      .expect(403);
    expect(errorOf(missing.body).code).toBe('CSRF_TOKEN_INVALID');
    const invalid = await request(app.getHttpServer())
      .patch(root + '/profile')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', 'invalid-csrf-fixture')
      .send({ firstName: 'Fixture' })
      .expect(403);
    expect(errorOf(invalid.body).code).toBe('CSRF_TOKEN_INVALID');
  });
});

function login(
  username: string,
  password = loginPassword,
): ReturnType<ReturnType<typeof request>['post']> {
  return request(app.getHttpServer())
    .post(root + '/login')
    .set('Origin', origin)
    .send({ username, password });
}

function changePassword(
  cookie: string,
  csrfToken: string,
  currentPassword: string,
  newPassword: string,
): ReturnType<typeof login> {
  return request(app.getHttpServer())
    .post(root + '/password')
    .set('Cookie', cookie)
    .set('X-CSRF-Token', csrfToken)
    .send({ currentPassword, newPassword });
}

function getSetCookie(response: Response): string {
  const headers: unknown = response.headers['set-cookie'];
  if (!Array.isArray(headers) || typeof headers[0] !== 'string')
    throw new Error('Expected the session cookie');
  return headers[0];
}

function getCookie(response: Response): string {
  return getSetCookie(response).split(';')[0];
}

async function signIn(
  user: User,
): Promise<{ cookie: string; csrfToken: string }> {
  const response = await login(user.username).expect(200);
  const csrfToken: unknown = meOf(response.body).csrfToken;
  if (typeof csrfToken !== 'string') throw new Error('Expected a CSRF token');
  return { cookie: getCookie(response), csrfToken };
}

async function expectFailures(usernames: string[]): Promise<void> {
  for (const username of usernames) {
    await login(username).expect(401);
  }
}
