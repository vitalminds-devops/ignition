import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { appConfig } from '#src/config/app-config.js';
import { configureApp } from '#src/configure-app.js';
import type { UserRole } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import {
  createDriver,
  uniqueLicenseNumber,
} from './factories/driver.factory.js';
import { createUser } from './factories/user.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const api = '/api/v1';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
let app: NestExpressApplication;
let passwordHash: string;
let uploads: string;
let image: Buffer;

type Session = { Cookie: string; 'X-CSRF-Token': string };
interface FileRef {
  id: string;
}
interface DriverBody {
  id: string;
  licenseExpiresOn: string;
  licenseStatus: string;
  licenseFront: FileRef | null;
  licenseBack: FileRef | null;
}
interface LicenseBody {
  id: string;
  driverId: string;
  expiresOn: string;
  isCurrent: boolean;
  front: FileRef | null;
  back: FileRef | null;
  createdBy: { id: string; name: string } | null;
  voidReason: string | null;
  voidedAt: string | null;
}

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
  uploads = await mkdtemp(join(tmpdir(), 'ignition-license-tests-'));
  image = await sharp({
    create: { width: 320, height: 200, channels: 3, background: '#dddddd' },
  })
    .png()
    .toBuffer();
});

beforeEach(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(appConfig.KEY)
    .useValue({ ...appConfig(), uploadsDir: uploads })
    .compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await prisma.$disconnect();
  await rm(uploads, { recursive: true, force: true });
});

function http(): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

async function sessionFor(
  role: UserRole,
  overrides: { canApproveJobOrders?: boolean } = {},
): Promise<Session> {
  const user = await createUser(prisma, { role, passwordHash, ...overrides });
  const response = await http()
    .post(api + '/auth/login')
    .set('Origin', origin)
    .send({ username: user.username, password })
    .expect(200);
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Sign-in response did not include a session cookie.');
  const { csrfToken } = dataOf(response.body) as { csrfToken: string };
  return { Cookie: cookies[0].split(';')[0], 'X-CSRF-Token': csrfToken };
}

async function upload(session: Session): Promise<string> {
  const response = await http()
    .post(api + '/files')
    .set(session)
    .field('category', 'LICENSE_IMAGE')
    .attach('file', image, 'license.png')
    .expect(201);
  return (dataOf(response.body) as { id: string }).id;
}

async function createViaApi(session: Session): Promise<DriverBody> {
  const response = await http()
    .post(api + '/drivers')
    .set(session)
    .send({
      firstName: 'Juan',
      lastName: 'Cruz',
      birthdate: '1990-05-20',
      contactNumber: '09171234567',
      licenseNumber: uniqueLicenseNumber(),
      licenseType: 'PROFESSIONAL',
      licenseIssuedOn: '2024-01-10',
      licenseExpiresOn: '2034-01-10',
      licenseFrontFileId: await upload(session),
      licenseBackFileId: await upload(session),
    })
    .expect(201);
  return dataOf(response.body) as DriverBody;
}

async function renew(
  session: Session,
  driverId: string,
  expiresOn: string,
): Promise<request.Response> {
  return http()
    .post(`${api}/drivers/${driverId}/licenses`)
    .set(session)
    .send({
      expiresOn,
      frontFileId: await upload(session),
      backFileId: await upload(session),
    });
}

async function getDriver(session: Session, id: string): Promise<DriverBody> {
  const response = await http()
    .get(`${api}/drivers/${id}`)
    .set(session)
    .expect(200);
  return dataOf(response.body) as DriverBody;
}

async function listLicenses(
  session: Session,
  driverId: string,
): Promise<LicenseBody[]> {
  const response = await http()
    .get(`${api}/drivers/${driverId}/licenses`)
    .set(session)
    .expect(200);
  return dataOf(response.body) as LicenseBody[];
}

it('creates a driver with its first license entry (AC-25.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  const [first, ...rest] = await listLicenses(fleet, driver.id);
  expect(rest).toEqual([]);
  expect(first).toMatchObject({
    expiresOn: '2034-01-10',
    isCurrent: true,
    front: { id: driver.licenseFront?.id },
    back: { id: driver.licenseBack?.id },
    createdBy: { name: expect.any(String) as unknown },
    voidedAt: null,
  });
});

it('makes a later renewal the current license (TC-47.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  const response = await renew(fleet, driver.id, '2039-01-10');
  expect(response.status).toBe(201);
  const renewal = dataOf(response.body) as LicenseBody;
  expect(renewal).toMatchObject({ expiresOn: '2039-01-10', isCurrent: true });

  const after = await getDriver(fleet, driver.id);
  expect(after).toMatchObject({
    licenseExpiresOn: '2039-01-10',
    licenseFront: { id: renewal.front?.id },
    licenseBack: { id: renewal.back?.id },
  });
  const entries = await listLicenses(fleet, driver.id);
  expect(
    entries.map(({ expiresOn, isCurrent }) => [expiresOn, isCurrent]),
  ).toEqual([
    ['2039-01-10', true],
    ['2034-01-10', false],
  ]);
  await expect(
    prisma.auditLog.count({
      where: { entityId: renewal.id, action: 'driver_license.created' },
    }),
  ).resolves.toBe(1);
});

it('refuses a renewal that does not expire after the current license (TC-47.2)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  for (const expiresOn of ['2034-01-10', '2030-01-10']) {
    const response = await renew(fleet, driver.id, expiresOn);
    expect(response.status).toBe(422);
    expect(errorOf(response.body).code).toBe('LICENSE_NOT_LATER');
    expect(errorOf(response.body).message).toContain('2034-01-10');
  }
  expect(await listLicenses(fleet, driver.id)).toHaveLength(1);
});

it('refuses renewals for an inactive driver', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  await http()
    .post(`${api}/drivers/${driver.id}/deactivate`)
    .set(fleet)
    .expect(200);
  const response = await renew(fleet, driver.id, '2039-01-10');
  expect(response.status).toBe(422);
  expect(errorOf(response.body).code).toBe('DRIVER_INACTIVE');
});

it('edits an entry and keeps the replaced image (TC-47.4)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  const [entry] = await listLicenses(fleet, driver.id);
  const replacement = await upload(fleet);
  const response = await http()
    .patch(`${api}/driver-licenses/${entry.id}`)
    .set(fleet)
    .send({ expiresOn: '2035-02-01', frontFileId: replacement })
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    expiresOn: '2035-02-01',
    front: { id: replacement },
  });
  expect(await getDriver(fleet, driver.id)).toMatchObject({
    licenseExpiresOn: '2035-02-01',
  });
  // The replaced image stays on record and downloadable (AC-47.4).
  await http()
    .get(`${api}/files/${String(entry.front?.id)}`)
    .set(fleet)
    .expect(200);
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: entry.id, action: 'driver_license.updated' },
  });
  expect(JSON.stringify(event.changes)).toContain(String(entry.front?.id));

  const sameImage = await http()
    .patch(`${api}/driver-licenses/${entry.id}`)
    .set(fleet)
    .send({ backFileId: replacement })
    .expect(400);
  expect(errorOf(sameImage.body).details).toEqual([
    expect.objectContaining({ field: 'backFileId' }),
  ]);
  const beforeIssue = await http()
    .patch(`${api}/driver-licenses/${entry.id}`)
    .set(fleet)
    .send({ expiresOn: '2024-01-01' })
    .expect(422);
  expect(errorOf(beforeIssue.body).code).toBe('LICENSE_BEFORE_ISSUE');
});

it('lets an old entry predate the issue date but never the current one (AC-25.3)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  const [first] = await listLicenses(fleet, driver.id);
  const renewal = dataOf(
    (await renew(fleet, driver.id, '2039-01-10')).body,
  ) as LicenseBody;
  // The renewed license's issue date is after the old license's expiry.
  await http()
    .patch(`${api}/drivers/${driver.id}`)
    .set(fleet)
    .send({ licenseIssuedOn: '2034-06-01' })
    .expect(200);
  await http()
    .patch(`${api}/driver-licenses/${first.id}`)
    .set(fleet)
    .send({ expiresOn: '2034-01-11' })
    .expect(200);
  const response = await http()
    .post(`${api}/driver-licenses/${renewal.id}/void`)
    .set(fleet)
    .send({ reason: 'Mistake' })
    .expect(422);
  expect(errorOf(response.body).code).toBe('LICENSE_BEFORE_ISSUE');
  expect(await getDriver(fleet, driver.id)).toMatchObject({
    licenseExpiresOn: '2039-01-10',
  });
});

it('voids an entry with a reason and falls back to the previous license (TC-47.4)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  const renewal = dataOf(
    (await renew(fleet, driver.id, '2044-01-10')).body,
  ) as LicenseBody;

  await http()
    .post(`${api}/driver-licenses/${renewal.id}/void`)
    .set(fleet)
    .send({ reason: ' ' })
    .expect(400);
  const response = await http()
    .post(`${api}/driver-licenses/${renewal.id}/void`)
    .set(fleet)
    .send({ reason: 'Wrong expiry year' })
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    voidReason: 'Wrong expiry year',
    voidedAt: expect.any(String) as unknown,
    isCurrent: false,
  });
  expect(await getDriver(fleet, driver.id)).toMatchObject({
    licenseExpiresOn: '2034-01-10',
  });
  const entries = await listLicenses(fleet, driver.id);
  expect(entries).toHaveLength(2);
  expect(entries.find(({ id }) => id === renewal.id)?.voidReason).toBe(
    'Wrong expiry year',
  );

  const edit = await http()
    .patch(`${api}/driver-licenses/${renewal.id}`)
    .set(fleet)
    .send({ expiresOn: '2045-01-10' })
    .expect(422);
  expect(errorOf(edit.body).code).toBe('LICENSE_VOIDED');
  // A voided image is still served to Fleet Officers (AC-47.3).
  await http()
    .get(`${api}/files/${String(renewal.front?.id)}`)
    .set(fleet)
    .expect(200);
});

it('refuses voiding the last license that counts (TC-BR-41)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  const [only] = await listLicenses(fleet, driver.id);
  const response = await http()
    .post(`${api}/driver-licenses/${only.id}/void`)
    .set(fleet)
    .send({ reason: 'Mistake' })
    .expect(422);
  expect(errorOf(response.body).code).toBe('LAST_LICENSE');
});

it.each([
  ['MAINTENANCE_OFFICER', false],
  ['VIEWER', false],
  ['VIEWER', true],
  ['DRIVER', false],
] as const)(
  'denies license entries to %s (approver: %s)',
  async (role, approver) => {
    const fleet = await sessionFor('FLEET_OFFICER');
    const driver = await createViaApi(fleet);
    const [entry] = await listLicenses(fleet, driver.id);
    const session = await sessionFor(role, { canApproveJobOrders: approver });
    await http()
      .get(`${api}/drivers/${driver.id}/licenses`)
      .set(session)
      .expect(403);
    await http()
      .post(`${api}/drivers/${driver.id}/licenses`)
      .set(session)
      .send({})
      .expect(403);
    await http()
      .patch(`${api}/driver-licenses/${entry.id}`)
      .set(session)
      .send({})
      .expect(403);
    await http()
      .post(`${api}/driver-licenses/${entry.id}/void`)
      .set(session)
      .send({ reason: 'x' })
      .expect(403);
    await http()
      .get(`${api}/files/${String(entry.front?.id)}`)
      .set(session)
      .expect(404);
  },
);

it('lets Admins manage license entries and returns 404 for unknown ones', async () => {
  const admin = await sessionFor('ADMIN');
  const driver = await createViaApi(admin);
  expect((await renew(admin, driver.id, '2039-01-10')).status).toBe(201);
  await http()
    .get(`${api}/drivers/${randomUUID()}/licenses`)
    .set(admin)
    .expect(404);
  await http()
    .patch(`${api}/driver-licenses/${randomUUID()}`)
    .set(admin)
    .send({ expiresOn: '2040-01-01' })
    .expect(404);
});

it('anonymizing deletes every license image, voided and replaced ones too (TC-ANON-01)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const admin = await sessionFor('ADMIN');
  const driver = await createViaApi(fleet);
  const [first] = await listLicenses(fleet, driver.id);
  const renewal = dataOf(
    (await renew(fleet, driver.id, '2044-01-10')).body,
  ) as LicenseBody;
  await http()
    .patch(`${api}/driver-licenses/${first.id}`)
    .set(fleet)
    .send({ backFileId: await upload(fleet) })
    .expect(200);
  await http()
    .post(`${api}/driver-licenses/${renewal.id}/void`)
    .set(fleet)
    .send({ reason: 'Mistake' })
    .expect(200);
  const entries = await listLicenses(fleet, driver.id);
  const fileIds = [
    first.front?.id,
    first.back?.id,
    ...entries.flatMap(({ front, back }) => [front?.id, back?.id]),
  ].map(String);

  await http()
    .post(`${api}/drivers/${driver.id}/deactivate`)
    .set(fleet)
    .expect(200);
  await http()
    .post(`${api}/drivers/${driver.id}/anonymize`)
    .set(admin)
    .expect(200);
  await expect(
    prisma.file.count({ where: { id: { in: fileIds } } }),
  ).resolves.toBe(0);
  const after = await listLicenses(fleet, driver.id);
  expect(after.every(({ front, back }) => !front && !back)).toBe(true);
  const renewAfter = await renew(fleet, driver.id, '2050-01-10');
  expect(renewAfter.status).toBe(422);
});

it('reads factory drivers with a first entry', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createDriver(prisma);
  expect(await listLicenses(fleet, driver.id)).toEqual([
    expect.objectContaining({ expiresOn: '2034-01-01', isCurrent: true }),
  ]);
});
