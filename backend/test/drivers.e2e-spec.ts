import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { PinoLogger } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { symbols } from 'pino';
import type { DestinationStream } from 'pino';
import sharp from 'sharp';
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
import { CLOCK } from '#src/common/clock.js';
import { appConfig } from '#src/config/app-config.js';
import { configureApp } from '#src/configure-app.js';
import type { User, UserRole } from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import {
  createDriver,
  uniqueLicenseNumber,
} from './factories/driver.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const api = '/api/v1';
const drivers = api + '/drivers';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
const restrictedFields = [
  'birthdate',
  'contactNumber',
  'licenseFront',
  'licenseBack',
];
let app: NestExpressApplication;
let passwordHash: string;
let uploads: string;
let image: Buffer;
let clockNow: Date | undefined;

type Session = { Cookie: string; 'X-CSRF-Token': string };
interface DriverBody {
  id: string;
  licenseNumber: string;
  licenseFront: { id: string } | null;
  licenseBack: { id: string } | null;
  [field: string]: unknown;
}

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
  uploads = await mkdtemp(join(tmpdir(), 'ignition-driver-tests-'));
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
    .overrideProvider(CLOCK)
    .useValue(() => clockNow ?? new Date())
    .compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  clockNow = undefined;
  await app.close();
});

afterAll(async () => {
  await prisma.$disconnect();
  await rm(uploads, { recursive: true, force: true });
});

function http(): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

function login(user: User): request.Test {
  return http()
    .post(api + '/auth/login')
    .set('Origin', origin)
    .send({ username: user.username, password });
}

async function signIn(user: User): Promise<Session> {
  const response = await login(user).expect(200);
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Sign-in response did not include a session cookie.');
  const { csrfToken } = dataOf(response.body) as { csrfToken: string };
  return { Cookie: cookies[0].split(';')[0], 'X-CSRF-Token': csrfToken };
}

async function sessionFor(role: UserRole): Promise<Session> {
  return signIn(await createUser(prisma, { role, passwordHash }));
}

async function uploadLicenseImage(session: Session): Promise<string> {
  const response = await http()
    .post(api + '/files')
    .set(session)
    .field('category', 'LICENSE_IMAGE')
    .attach('file', image, 'license.png')
    .expect(201);
  return (dataOf(response.body) as { id: string }).id;
}

async function driverBody(
  session: Session,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const [licenseFrontFileId, licenseBackFileId] = [
    await uploadLicenseImage(session),
    await uploadLicenseImage(session),
  ];
  return {
    firstName: 'Juan',
    middleName: 'Dela',
    lastName: 'Cruz',
    birthdate: '1990-05-20',
    contactNumber: '09171234567',
    licenseNumber: uniqueLicenseNumber(),
    licenseType: 'PROFESSIONAL',
    licenseIssuedOn: '2024-01-10',
    licenseExpiresOn: '2034-01-10',
    licenseFrontFileId,
    licenseBackFileId,
    ...overrides,
  };
}

async function createViaApi(
  session: Session,
  overrides: Record<string, unknown> = {},
): Promise<DriverBody> {
  const response = await http()
    .post(drivers)
    .set(session)
    .send(await driverBody(session, overrides))
    .expect(201);
  return dataOf(response.body) as DriverBody;
}

it('returns 401 without a session', async () => {
  await http().get(drivers).expect(401);
  await http().post(drivers).set('Origin', origin).send({}).expect(401);
});

it('keeps credentials and driver details out of request logs (TC-LOG-01)', async () => {
  const logger = PinoLogger.root;
  const previousLevel = logger.level;
  const destination = Reflect.get(
    logger,
    symbols.streamSym,
  ) as DestinationStream;
  const write = vi.spyOn(destination, 'write').mockReturnValue(undefined);
  logger.level = 'info';
  try {
    const user = await createUser(prisma, {
      role: 'FLEET_OFFICER',
      passwordHash,
    });
    const loginResponse = await login(user)
      .set('X-Request-Id', 'privacy-login')
      .expect(200);
    const { csrfToken } = dataOf(loginResponse.body) as { csrfToken: string };
    const cookies = loginResponse.get('Set-Cookie');
    if (!cookies?.length)
      throw new Error('Sign-in did not set a session cookie.');
    const session = {
      Cookie: cookies[0].split(';')[0],
      'X-CSRF-Token': csrfToken,
    };
    const body = await driverBody(session, {
      firstName: 'SyntheticPrivacyGivenName',
      lastName: 'SyntheticPrivacyFamilyName',
    });
    await http()
      .post(drivers)
      .set(session)
      .set('X-Request-Id', 'privacy-driver-create')
      .send(body)
      .expect(201);

    const logs = write.mock.calls.map(([chunk]) => chunk).join('');
    expect(logs).toContain('"requestId":"privacy-login"');
    expect(logs).toContain('"requestId":"privacy-driver-create"');
    for (const privateValue of [
      password,
      user.username,
      session.Cookie.split('=')[1],
      csrfToken,
      body.firstName,
      body.lastName,
      body.birthdate,
      body.contactNumber,
      body.licenseNumber,
    ]) {
      expect(logs).not.toContain(privateValue);
    }
  } finally {
    logger.level = previousLevel;
    write.mockRestore();
  }
});

it('creates an Active driver with an E.164 contact number and audits it (TC-25.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const partner = await createLookupValue(prisma, { type: 'PARTNER' });
  const body = await driverBody(fleet, { partnerId: partner.id });
  const response = await http().post(drivers).set(fleet).send(body).expect(201);
  const created = dataOf(response.body) as DriverBody;
  expect(created).toMatchObject({
    firstName: 'Juan',
    middleName: 'Dela',
    lastName: 'Cruz',
    birthdate: '1990-05-20',
    contactNumber: '+639171234567',
    partner: { id: partner.id, name: partner.name },
    licenseNumber: body.licenseNumber,
    licenseType: 'PROFESSIONAL',
    licenseIssuedOn: '2024-01-10',
    licenseExpiresOn: '2034-01-10',
    licenseStatus: 'VALID',
    licenseFront: { id: body.licenseFrontFileId, category: 'LICENSE_IMAGE' },
    licenseBack: { id: body.licenseBackFileId, category: 'LICENSE_IMAGE' },
    isActive: true,
    currentVehicle: null,
    linkedUserId: null,
    anonymizedAt: null,
  });
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: created.id, action: 'driver.created' },
  });
  expect(event.entityType).toBe('Driver');
  expect(JSON.stringify(event.changes)).not.toContain(body.licenseNumber);
});

it.each([
  [
    'a malformed contact number',
    { contactNumber: '9171234567' },
    'contactNumber',
  ],
  [
    'a missing license image',
    { licenseBackFileId: undefined },
    'licenseBackFileId',
  ],
  ['an unknown field', { isActive: false }, ''],
  ['an unknown license type', { licenseType: 'STUDENT' }, 'licenseType'],
])('rejects %s with 400', async (_case, overrides, field) => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const response = await http()
    .post(drivers)
    .set(fleet)
    .send(await driverBody(fleet, overrides))
    .expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
  if (field)
    expect(errorOf(response.body).details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })]),
    );
});

it('refuses a license number already used, ignoring case and spaces (TC-25.2)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const number = uniqueLicenseNumber();
  const first = await createViaApi(fleet, { licenseNumber: number });
  const duplicate = await http()
    .post(drivers)
    .set(fleet)
    .send(
      await driverBody(fleet, {
        licenseNumber: ' ' + number.toLowerCase().replace('-', ' -'),
      }),
    )
    .expect(409);
  expect(errorOf(duplicate.body).code).toBe('CONFLICT');

  const other = await createViaApi(fleet);
  await http()
    .patch(`${drivers}/${other.id}`)
    .set(fleet)
    .send({ licenseNumber: number })
    .expect(409);
  await http()
    .patch(`${drivers}/${first.id}`)
    .set(fleet)
    .send({ licenseNumber: number.toLowerCase() })
    .expect(200);
});

it('names the license number when another save takes it first (TC-25.2)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const other = await createViaApi(fleet);
  const [created, edited] = [uniqueLicenseNumber(), uniqueLicenseNumber()];
  const body = await driverBody(fleet, { licenseNumber: created });
  const requests = [
    { number: created, send: () => http().post(drivers).set(fleet).send(body) },
    {
      number: edited,
      send: () =>
        http()
          .patch(`${drivers}/${other.id}`)
          .set(fleet)
          .send({ licenseNumber: edited }),
    },
  ];
  for (const { number, send } of requests) {
    const refused = await prisma.$transaction(
      async (tx) => {
        const [connection] = await tx.$queryRaw<
          { pid: number }[]
        >`SELECT pg_backend_pid() AS pid`;
        await createDriver(tx as typeof prisma, { licenseNumber: number });
        const pending = Promise.resolve(send());
        // The save passed its own check and now waits for this one to commit.
        await vi.waitFor(
          async () => {
            const blocked = await prisma.$queryRaw<unknown[]>`
            SELECT 1 FROM pg_stat_activity
            WHERE ${connection.pid}::integer = ANY (pg_blocking_pids(pid))`;
            expect(blocked).not.toEqual([]);
          },
          { timeout: 5_000 },
        );
        return { pending };
      },
      { timeout: 15_000 },
    );
    const response = await refused.pending;
    expect(response.status).toBe(409);
    expect(errorOf(response.body)).toMatchObject({
      code: 'CONFLICT',
      details: [
        {
          field: 'licenseNumber',
          message: 'This license number is already used by another driver.',
        },
      ],
    });
  }
});

it('bounds the normalized license on create and PATCH', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const exact = 'A' + 'ß'.repeat(24) + '1';
  const oversized = exact + '2';
  const failure = await http()
    .post(drivers)
    .set(session)
    .send(await driverBody(session, { licenseNumber: oversized }))
    .expect(400);
  expect(errorOf(failure.body).details).toMatchObject([
    { field: 'licenseNumber' },
  ]);
  const { id } = await createViaApi(session, { licenseNumber: exact });
  const url = `${drivers}/${id}`;
  const edit = await http()
    .patch(url)
    .set(session)
    .send({ licenseNumber: oversized })
    .expect(400);
  expect(errorOf(edit.body).details).toMatchObject([
    { field: 'licenseNumber' },
  ]);
  await prisma.driver.update({
    where: { id },
    data: { licenseNumber: oversized },
  });
  await http()
    .patch(url)
    .set(session)
    .send({ licenseNumber: oversized, firstName: 'Jose' })
    .expect(200);
  const corrected = 'B' + exact.slice(1);
  await http()
    .patch(url)
    .set(session)
    .send({ licenseNumber: corrected })
    .expect(200);
  await expect(
    prisma.driver.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ licenseKey: corrected.toUpperCase() });
});

it('requires a driver to be at least 18 on Manila today (TC-BR-44)', async () => {
  clockNow = new Date('2026-11-29T16:00:00.000Z');
  const session = await sessionFor('FLEET_OFFICER');
  const input = await driverBody(session);
  const disallowed = ['2008-12-01', '2026-12-01', '0000-01-01', '9999-12-31'];
  for (const birthdate of disallowed) {
    const rejected = await http()
      .post(drivers)
      .set(session)
      .send({ ...input, birthdate })
      .expect(400);
    expect(errorOf(rejected.body).details).toMatchObject([
      { field: 'birthdate' },
    ]);
  }
  const accepted = await http()
    .post(drivers)
    .set(session)
    .send({ ...input, birthdate: '2008-11-30' })
    .expect(201);
  const { id } = dataOf(accepted.body) as DriverBody;
  const patch = (birthdate: string) =>
    http().patch(`${drivers}/${id}`).set(session).send({ birthdate });
  for (const day of disallowed) {
    const rejected = await patch(day).expect(400);
    expect(errorOf(rejected.body).details).toMatchObject([
      { field: 'birthdate' },
    ]);
  }
  await expect(
    prisma.driver.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ birthdate: new Date('2008-11-30') });
  expect(dataOf((await patch('0001-01-01').expect(200)).body)).toMatchObject({
    birthdate: '0001-01-01',
  });
  const historical = await http()
    .post(drivers)
    .set(session)
    .send({ ...(await driverBody(session)), birthdate: '0001-01-01' })
    .expect(201);
  expect(dataOf(historical.body)).toMatchObject({ birthdate: '0001-01-01' });
});

it('refuses an expiry date on or before the issue date (TC-25.3)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const response = await http()
    .post(drivers)
    .set(fleet)
    .send(
      await driverBody(fleet, {
        licenseIssuedOn: '2026-01-10',
        licenseExpiresOn: '2026-01-10',
      }),
    )
    .expect(400);
  expect(errorOf(response.body).details).toEqual([
    expect.objectContaining({ field: 'licenseExpiresOn' }),
  ]);
  const driver = await createViaApi(fleet);
  const lateIssue = await http()
    .patch(`${drivers}/${driver.id}`)
    .set(fleet)
    .send({ licenseIssuedOn: '2034-02-01' })
    .expect(400);
  expect(errorOf(lateIssue.body).details).toEqual([
    expect.objectContaining({
      field: 'licenseIssuedOn',
      message: "The issue date must be before the current license's expiry.",
    }),
  ]);
});

it('requires a license issued after birth and not in the future, for changed dates only (TC-BR-44)', async () => {
  clockNow = new Date('2026-11-29T16:00:00.000Z');
  const session = await sessionFor('FLEET_OFFICER');
  const input = await driverBody(session, { birthdate: '1990-05-20' });
  for (const licenseIssuedOn of ['1990-05-20', '2026-12-01']) {
    const response = await http()
      .post(drivers)
      .set(session)
      .send({ ...input, licenseIssuedOn })
      .expect(400);
    expect(errorOf(response.body).details).toMatchObject([
      { field: 'licenseIssuedOn' },
    ]);
  }
  const created = await http()
    .post(drivers)
    .set(session)
    .send({ ...input, licenseIssuedOn: '2007-01-10' })
    .expect(201);
  const { id } = dataOf(created.body) as DriverBody;
  const patch = (json: object) =>
    http().patch(`${drivers}/${id}`).set(session).send(json);
  const future = await patch({ licenseIssuedOn: '2026-12-01' }).expect(400);
  expect(errorOf(future.body).details).toMatchObject([
    { field: 'licenseIssuedOn' },
  ]);
  const late = await patch({ birthdate: '2007-01-10' }).expect(400);
  expect(errorOf(late.body).details).toMatchObject([{ field: 'birthdate' }]);

  await prisma.driver.update({
    where: { id },
    data: {
      birthdate: new Date('2015-01-01'),
      licenseIssuedOn: new Date('2014-01-01'),
    },
  });
  await patch({
    firstName: 'Jose',
    birthdate: '2015-01-01',
    licenseIssuedOn: '2014-01-01',
  }).expect(200);
});

it('changes the expiry and images only through the license history (AC-47.5)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  for (const field of [
    { licenseExpiresOn: '2035-01-09' },
    { licenseFrontFileId: await uploadLicenseImage(fleet) },
    { licenseBackFileId: await uploadLicenseImage(fleet) },
  ])
    await http()
      .patch(`${drivers}/${driver.id}`)
      .set(fleet)
      .send(field)
      .expect(400);
});

it('checks the partner is an active PARTNER lookup and files are unused license images', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const department = await createLookupValue(prisma, { type: 'DEPARTMENT' });
  const wrongType = await http()
    .post(drivers)
    .set(fleet)
    .send(await driverBody(fleet, { partnerId: department.id }))
    .expect(422);
  expect(errorOf(wrongType.body).code).toBe('LOOKUP_TYPE_MISMATCH');

  const used = await createViaApi(fleet);
  const reused = await http()
    .post(drivers)
    .set(fleet)
    .send(
      await driverBody(fleet, {
        licenseFrontFileId: used.licenseFront?.id,
      }),
    )
    .expect(422);
  expect(errorOf(reused.body).code).toBe('FILE_CATEGORY_MISMATCH');

  const sameImage = await uploadLicenseImage(fleet);
  await http()
    .post(drivers)
    .set(fleet)
    .send(
      await driverBody(fleet, {
        licenseFrontFileId: sameImage,
        licenseBackFileId: sameImage,
      }),
    )
    .expect(400);
});

it('accepts an omitted issue date and lets an editor clear a stored issue date', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet, { licenseIssuedOn: undefined });
  expect(driver.licenseIssuedOn).toBeNull();

  const dated = await createViaApi(fleet);
  const cleared = await http()
    .patch(`${drivers}/${dated.id}`)
    .set(fleet)
    .send({ licenseIssuedOn: null })
    .expect(200);
  expect(dataOf(cleared.body)).toMatchObject({
    licenseIssuedOn: null,
    licenseExpiresOn: '2034-01-10',
  });
});

it('serves license images only to Admins and Fleet Officers (TC-25.4)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  const fileUrl = `${api}/files/${String(driver.licenseFront?.id)}`;
  await http().get(fileUrl).set(fleet).expect(200);
  await http()
    .get(fileUrl)
    .set(await sessionFor('ADMIN'))
    .expect(200);
  for (const role of ['MAINTENANCE_OFFICER', 'VIEWER', 'DRIVER'] as const)
    await http()
      .get(fileUrl)
      .set(await sessionFor(role))
      .expect(404);
});

it.each(['ADMIN', 'FLEET_OFFICER'] as const)(
  'shows every driver field to %s',
  async (role) => {
    const fleet = await sessionFor('FLEET_OFFICER');
    const driver = await createViaApi(fleet);
    const response = await http()
      .get(`${drivers}/${driver.id}`)
      .set(await sessionFor(role))
      .expect(200);
    const body = dataOf(response.body) as DriverBody;
    for (const field of restrictedFields) expect(body).toHaveProperty(field);
    expect(body.licenseNumber).toBe(driver.licenseNumber);
  },
);

it.each(['MAINTENANCE_OFFICER', 'VIEWER'] as const)(
  'masks the license number and hides personal fields from %s',
  async (role) => {
    const fleet = await sessionFor('FLEET_OFFICER');
    const driver = await createViaApi(fleet);
    const session = await sessionFor(role);
    const one = await http()
      .get(`${drivers}/${driver.id}`)
      .set(session)
      .expect(200);
    const list = await http()
      .get(drivers)
      .set(session)
      .query({ pageSize: 100 })
      .expect(200);
    const listed = (dataOf(list.body) as DriverBody[]).find(
      ({ id }) => id === driver.id,
    );
    for (const body of [dataOf(one.body) as DriverBody, listed]) {
      for (const field of restrictedFields)
        expect(body).not.toHaveProperty(field);
      expect(body?.licenseNumber).toBe('••••' + driver.licenseNumber.slice(-4));
    }
    // Search can't probe the hidden license number.
    const search = await http()
      .get(drivers)
      .set(session)
      .query({ q: driver.licenseNumber })
      .expect(200);
    expect(dataOf(search.body)).toEqual([]);
  },
);

it.each(['MAINTENANCE_OFFICER', 'VIEWER', 'DRIVER'] as const)(
  'denies driver changes to %s',
  async (role) => {
    const session = await sessionFor(role);
    const driver = await createDriver(prisma);
    await http().post(drivers).set(session).send({}).expect(403);
    await http()
      .patch(`${drivers}/${driver.id}`)
      .set(session)
      .send({ firstName: 'Changed' })
      .expect(403);
    for (const action of ['deactivate', 'activate', 'anonymize'])
      await http()
        .post(`${drivers}/${driver.id}/${action}`)
        .set(session)
        .expect(403);
  },
);

it('denies driver reads to Drivers', async () => {
  const session = await sessionFor('DRIVER');
  const driver = await createDriver(prisma);
  await http().get(drivers).set(session).expect(403);
  await http().get(`${drivers}/${driver.id}`).set(session).expect(403);
});

it('returns 404 for an unknown driver', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const id = randomUUID();
  await http().get(`${drivers}/${id}`).set(fleet).expect(404);
  await http()
    .patch(`${drivers}/${id}`)
    .set(fleet)
    .send({ firstName: 'X' })
    .expect(404);
  await http().post(`${drivers}/${id}/deactivate`).set(fleet).expect(404);
  await http().get(`${drivers}/${id}/history`).set(fleet).expect(404);
});

it('deactivation signs out the linked user and blocks sign-in until reactivated (TC-25.5)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createDriver(prisma);
  const user = await createUser(prisma, {
    role: 'DRIVER',
    passwordHash,
    driver: { connect: { id: driver.id } },
  });
  const driverSession = await signIn(user);

  const response = await http()
    .post(`${drivers}/${driver.id}/deactivate`)
    .set(fleet)
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    isActive: false,
    linkedUserId: user.id,
  });
  await http()
    .get(api + '/auth/me')
    .set(driverSession)
    .expect(401);
  const refused = await login(user);
  expect(errorOf(refused.body).code).toBe('ACCOUNT_INACTIVE');

  await http().post(`${drivers}/${driver.id}/activate`).set(fleet).expect(200);
  await login(user).expect(200);
});

it('anonymizes an inactive driver, deletes the license images, and audits it (NFR-08)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const admin = await sessionFor('ADMIN');
  const driver = await createViaApi(fleet);
  const url = `${drivers}/${driver.id}`;

  await http().post(`${url}/anonymize`).set(fleet).expect(403);
  const active = await http().post(`${url}/anonymize`).set(admin).expect(422);
  expect(errorOf(active.body).code).toBe('DRIVER_ACTIVE');

  await http().post(`${url}/deactivate`).set(fleet).expect(200);
  const response = await http().post(`${url}/anonymize`).set(admin).expect(200);
  expect(dataOf(response.body)).toMatchObject({
    firstName: 'Anonymized',
    middleName: null,
    lastName: 'Anonymized',
    birthdate: '1900-01-01',
    contactNumber: '+639000000000',
    licenseNumber: 'ANONYMIZED',
    licenseFront: null,
    licenseBack: null,
    isActive: false,
    anonymizedAt: expect.any(String) as unknown,
  });
  const stored = await prisma.driver.findUniqueOrThrow({
    where: { id: driver.id },
  });
  expect(stored.licenseKey).toBe(`ANON-${driver.id}`);
  await expect(
    prisma.file.count({
      where: {
        id: {
          in: [String(driver.licenseFront?.id), String(driver.licenseBack?.id)],
        },
      },
    }),
  ).resolves.toBe(0);
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: driver.id, action: 'driver.anonymized' },
  });
  expect(JSON.stringify(event.changes)).not.toContain('Cruz');

  const reactivate = await http()
    .post(`${url}/activate`)
    .set(fleet)
    .expect(422);
  expect(errorOf(reactivate.body).code).toBe('DRIVER_ANONYMIZED');
});

it('filters by status, partner, license status, and search, and stays paginated (TC-25.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const partner = await createLookupValue(prisma, { type: 'PARTNER' });
  const tag = 'Zq' + randomUUID().slice(0, 6);
  const [expired, inactive] = await Promise.all([
    createDriver(prisma, {
      lastName: tag + 'Expired',
      partnerId: partner.id,
      licenseIssuedOn: new Date('2015-01-01T00:00:00Z'),
      licenseExpiresOn: new Date('2020-01-01T00:00:00Z'),
    }),
    createDriver(prisma, { lastName: tag + 'Inactive', isActive: false }),
  ]);
  const ids = async (query: Record<string, string>) => {
    const response = await http()
      .get(drivers)
      .set(fleet)
      .query({ q: tag, ...query })
      .expect(200);
    return (dataOf(response.body) as DriverBody[]).map(({ id }) => id);
  };
  await expect(ids({})).resolves.toEqual([expired.id, inactive.id]);
  await expect(ids({ isActive: 'false' })).resolves.toEqual([inactive.id]);
  await expect(ids({ partnerId: partner.id })).resolves.toEqual([expired.id]);
  await expect(ids({ licenseStatus: 'EXPIRED' })).resolves.toEqual([
    expired.id,
  ]);
  await expect(ids({ sort: 'licenseExpiresOn:asc' })).resolves.toEqual([
    expired.id,
    inactive.id,
  ]);
  const byLicense = await http()
    .get(drivers)
    .set(fleet)
    .query({ q: expired.licenseNumber.toLowerCase() })
    .expect(200);
  expect(dataOf(byLicense.body)).toEqual([
    expect.objectContaining({ id: expired.id }),
  ]);
  const page = await http()
    .get(drivers)
    .set(fleet)
    .query({ pageSize: 1 })
    .expect(200);
  expect(page.body).toMatchObject({ meta: { page: 1, pageSize: 1 } });
  await http()
    .get(drivers)
    .set(fleet)
    .query({ sort: 'birthdate:asc' })
    .expect(400);
});

it('lists a driver change history for office roles with personal values masked', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const driver = await createViaApi(fleet);
  await http()
    .patch(`${drivers}/${driver.id}`)
    .set(fleet)
    .send({ licenseType: 'NON_PROFESSIONAL', contactNumber: '+639181112222' })
    .expect(200);
  const response = await http()
    .get(`${drivers}/${driver.id}/history`)
    .set(await sessionFor('MAINTENANCE_OFFICER'))
    .expect(200);
  const [latest] = dataOf(response.body) as {
    action: string;
    changes: { field: string; from: unknown; to: unknown }[];
  }[];
  expect(latest.action).toBe('driver.updated');
  expect(latest.changes).toEqual(
    expect.arrayContaining([
      { field: 'licenseType', from: 'PROFESSIONAL', to: 'NON_PROFESSIONAL' },
      { field: 'contactNumber', from: '••••4567', to: '••••2222' },
    ]),
  );
});

it('database CHECKs reject bad license dates and driver links on other roles', async () => {
  await expect(
    createDriver(prisma, {
      licenseIssuedOn: new Date('2026-01-01T00:00:00Z'),
      licenseExpiresOn: new Date('2026-01-01T00:00:00Z'),
    }),
  ).rejects.toThrow('drivers_license_dates_ordered');
  const driver = await createDriver(prisma);
  await expect(
    createUser(prisma, {
      role: 'VIEWER',
      driver: { connect: { id: driver.id } },
    }),
  ).rejects.toThrow('users_driver_link_matches_role');
});
