import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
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
import { configureApp } from '#src/configure-app.js';
import type {
  Driver,
  User,
  UserRole,
  Vehicle,
} from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createDriver } from './factories/driver.factory.js';
import { createFile } from './factories/file.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import {
  createCompanyVehicle,
  uniquePlate,
} from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const api = '/api/v1';
const carWashes = api + '/car-washes';
const vehicleOptions = carWashes + '/vehicle-options';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
let app: NestExpressApplication;
let passwordHash: string;
let photo: Buffer;
// Set by a test to pin the server's clock; null means the real time.
let clockNow: Date | null = null;

type Session = { Cookie: string; 'X-CSRF-Token': string };
interface DriverLogin {
  session: Session;
  driver: Driver;
  user: User;
}
interface CarWashBody {
  id: string;
  photo: { id: string };
  [field: string]: unknown;
}

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
  photo = await sharp({
    create: { width: 64, height: 48, channels: 3, background: '#88aacc' },
  })
    .png()
    .toBuffer();
});

beforeEach(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CLOCK)
    .useValue(() => clockNow ?? new Date())
    .compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  clockNow = null;
  await app.close();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function http(): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

async function signIn(user: User): Promise<Session> {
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

async function sessionFor(role: UserRole): Promise<Session> {
  return signIn(await createUser(prisma, { role, passwordHash }));
}

async function driverLogin(): Promise<DriverLogin> {
  const driver = await createDriver(prisma);
  const user = await createUser(prisma, {
    role: 'DRIVER',
    passwordHash,
    driver: { connect: { id: driver.id } },
  });
  return { session: await signIn(user), driver, user };
}

async function uploadPhoto(session: Session): Promise<string> {
  const response = await http()
    .post(api + '/files')
    .set(session)
    .field('category', 'CAR_WASH_PHOTO')
    .attach('file', photo, 'wash.png')
    .expect(201);
  return (dataOf(response.body) as { id: string }).id;
}

async function washBody(
  session: Session,
  vehicle: Vehicle,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  return {
    vehicleId: vehicle.id,
    washDate: '2026-11-30',
    location: 'Calapan Shell',
    notes: 'Interior vacuumed',
    photoFileId: await uploadPhoto(session),
    ...overrides,
  };
}

function record(session: Session, body: Record<string, unknown>) {
  return http().post(carWashes).set(session).send(body);
}

it.each(['removed', 'attached'] as const)(
  'refuses a wash replay when its photo is %s',
  async (state) => {
    clockNow = new Date('2026-11-29T16:10:00.000Z');
    const { session } = await driverLogin();
    const vehicle = await createCompanyVehicle(prisma);
    const input = await washBody(session, vehicle);
    const photoFileId = String(input.photoFileId);
    let savedId: string | undefined;
    if (state === 'removed') {
      await prisma.file.delete({ where: { id: photoFileId } });
    } else {
      const saved = await record(session, input).expect(201);
      savedId = (dataOf(saved.body) as CarWashBody).id;
    }
    const key = randomUUID();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const refused = await record(session, {
        ...input,
        capturedAt: '2026-11-29T16:02:00.000Z',
      })
        .set('Idempotency-Key', key)
        .expect(422);
      expect(errorOf(refused.body).code).toBe('FILE_CATEGORY_MISMATCH');
    }
    const records = await prisma.carWash.findMany({
      where: { vehicleId: vehicle.id },
    });
    if (savedId) expect(records).toMatchObject([{ id: savedId, photoFileId }]);
    else expect(records).toEqual([]);
  },
);

it('validates manual wash days in Manila and uses the accepted capture day for replay', async () => {
  clockNow = new Date('2026-11-29T15:58:00.000Z');
  const { session } = await driverLogin();
  const vehicle = await createCompanyVehicle(prisma);
  const input = await washBody(session, vehicle, { washDate: '2026-11-29' });
  for (const washDate of [
    '2026-11-30',
    '0000-01-01',
    '1999-12-31',
    '9999-12-31',
  ]) {
    const response = await record(session, { ...input, washDate }).expect(400);
    expect(errorOf(response.body).details).toMatchObject([
      { field: 'washDate' },
    ]);
  }
  const saved = await record(session, input).expect(201);
  const { id, photo } = dataOf(saved.body) as CarWashBody;
  clockNow = new Date('2026-11-29T16:10:00.000Z');
  const patch = (json: object) =>
    http().patch(`${carWashes}/${id}`).set(session).send(json);
  for (const washDate of [
    '2026-12-01',
    '0000-01-01',
    '1999-12-31',
    '9999-12-31',
  ]) {
    const invalid = await patch({ washDate }).expect(400);
    expect(errorOf(invalid.body).details).toMatchObject([
      { field: 'washDate' },
    ]);
  }
  await expect(
    prisma.carWash.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ washDate: new Date('2026-11-29') });
  const historical = await patch({ washDate: '2000-01-01' }).expect(200);
  expect(dataOf(historical.body)).toMatchObject({
    washDate: '2000-01-01',
    photo,
  });
  const corrected = await patch({ washDate: '2026-11-30' }).expect(200);
  expect(dataOf(corrected.body)).toMatchObject({
    washDate: '2026-11-30',
    photo,
  });

  clockNow = new Date('2026-11-29T15:58:00.000Z');
  const replay = await washBody(session, vehicle);
  const early = await record(session, {
    ...replay,
    capturedAt: '2026-11-29T16:04:00.000Z',
  }).expect(422);
  expect(errorOf(early.body).code).toBe('CAPTURED_AT_OUT_OF_RANGE');
  const accepted = await record(session, {
    ...replay,
    capturedAt: '2026-11-29T16:02:00.000Z',
  }).expect(201);
  expect(dataOf(accepted.body)).toMatchObject({ washDate: '2026-11-30' });
});

async function personalVehicle(): Promise<Vehicle> {
  const department = await createLookupValue(prisma, { type: 'DEPARTMENT' });
  const plateNumber = uniquePlate();
  return prisma.vehicle.create({
    data: {
      ownership: 'PERSONAL',
      plateNumber,
      plateKey: plateNumber.replaceAll(' ', ''),
      brand: 'Toyota',
      model: 'Vios',
      ownerFirstName: 'Test',
      ownerLastName: 'Owner',
      ownerDepartmentId: department.id,
    },
  });
}

it('requires a session and the right role', async () => {
  await http().get(carWashes).expect(401);
  const fleet = await sessionFor('FLEET_OFFICER');
  await http().get(carWashes).set(fleet).expect(200);
  await record(fleet, {}).expect(403);
  await record(await sessionFor('VIEWER'), {}).expect(403);
});

it('lists only eligible vehicle references for a Driver and pages through matches (TC-31.1a)', async () => {
  const brand = 'Wash picker ' + randomUUID();
  const first = await createCompanyVehicle(prisma, {
    brand,
    plateNumber: 'WASH A ' + uniquePlate(),
  });
  const second = await createCompanyVehicle(prisma, {
    brand,
    plateNumber: 'WASH B ' + uniquePlate(),
  });
  await createCompanyVehicle(prisma, {
    brand,
    manualStatus: 'DISPOSED',
    manualStatusReason: 'Test fixture',
  });
  const personal = await personalVehicle();
  await prisma.vehicle.update({ where: { id: personal.id }, data: { brand } });
  const { session, driver, user } = await driverLogin();
  await prisma.assignment.create({
    data: {
      driverId: driver.id,
      vehicleId: first.id,
      startedAt: new Date(),
      startedById: user.id,
    },
  });
  const response = await http()
    .get(vehicleOptions)
    .set(session)
    .query({ q: brand.toLowerCase(), page: 2, pageSize: 1 })
    .expect(200);
  expect(response.body).toEqual({
    data: [
      {
        id: second.id,
        plateNumber: second.plateNumber,
        brand,
        model: second.model,
      },
    ],
    meta: { page: 2, pageSize: 1, totalItems: 2, totalPages: 2 },
  });
  await http()
    .get(api + '/vehicles/' + first.id)
    .set(session)
    .expect(200);
  await http()
    .get(api + '/vehicles/' + second.id)
    .set(session)
    .expect(404);
});

it('requires wash creation permission to list vehicle choices', async () => {
  await http().get(vehicleOptions).expect(401);
  const maintenance = await sessionFor('MAINTENANCE_OFFICER');
  await http().get(vehicleOptions).set(maintenance).expect(200);
  const viewer = await sessionFor('VIEWER');
  await http().get(vehicleOptions).set(viewer).expect(403);
});

it('rejects invalid car wash vehicle option queries', async () => {
  const admin = await sessionFor('ADMIN');
  await http()
    .get(vehicleOptions)
    .set(admin)
    .query({ pageSize: 101 })
    .expect(400);
});

it('saves a Driver car wash with the driver set to them (TC-31.1)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session, driver, user } = await driverLogin();
  const someoneElse = await createDriver(prisma);
  const body = await washBody(session, vehicle, { driverId: someoneElse.id });
  const response = await record(session, body).expect(201);
  expect(dataOf(response.body)).toMatchObject({
    vehicle: { id: vehicle.id, plateNumber: vehicle.plateNumber },
    driver: { id: driver.id },
    washDate: '2026-11-30',
    location: 'Calapan Shell',
    notes: 'Interior vacuumed',
    photo: { id: body.photoFileId, category: 'CAR_WASH_PHOTO' },
    createdBy: { id: user.id },
  });
});

it.each([
  ['a location over 100 characters', { location: 'x'.repeat(101) }],
  ['notes over 2,000 characters', { notes: 'x'.repeat(2001) }],
  ['a missing photo', { photoFileId: undefined }],
  ['a bad date', { washDate: '2026-02-30' }],
])('rejects %s (TC-31.1)', async (_case, overrides) => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin();
  const response = await record(
    session,
    await washBody(session, vehicle, overrides),
  ).expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it('refuses a photo of another category or one already used (TC-31.1)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session, user } = await driverLogin();
  const license = await createFile(prisma, user.id);
  const wrong = await record(
    session,
    await washBody(session, vehicle, { photoFileId: license.id }),
  ).expect(422);
  expect(errorOf(wrong.body).code).toBe('FILE_CATEGORY_MISMATCH');
  const body = await washBody(session, vehicle);
  await record(session, body).expect(201);
  const reused = await record(session, body).expect(422);
  expect(errorOf(reused.body).code).toBe('FILE_CATEGORY_MISMATCH');
});

it('refuses Personal and Disposed vehicles (TC-BR-07a)', async () => {
  const [personal, disposed] = await Promise.all([
    personalVehicle(),
    createCompanyVehicle(prisma, {
      manualStatus: 'DISPOSED',
      manualStatusReason: 'Sold',
      manualStatusSetAt: new Date(),
    }),
  ]);
  const { session } = await driverLogin();
  const notCompany = await record(
    session,
    await washBody(session, personal),
  ).expect(422);
  expect(errorOf(notCompany.body).code).toBe('VEHICLE_NOT_COMPANY');
  const gone = await record(session, await washBody(session, disposed)).expect(
    422,
  );
  expect(errorOf(gone.body).code).toBe('VEHICLE_DISPOSED');
});

it('shows Drivers only their own car washes and photos (TC-31.2)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const me = await driverLogin();
  const other = await driverLogin();
  const own = dataOf(
    (await record(me.session, await washBody(me.session, vehicle)).expect(201))
      .body,
  ) as CarWashBody;
  const foreign = dataOf(
    (
      await record(
        other.session,
        await washBody(other.session, vehicle),
      ).expect(201)
    ).body,
  ) as CarWashBody;
  const list = await http().get(carWashes).set(me.session).expect(200);
  expect((dataOf(list.body) as CarWashBody[]).map(({ id }) => id)).toEqual([
    own.id,
  ]);
  await http().get(`${carWashes}/${foreign.id}`).set(me.session).expect(404);
  await http()
    .patch(`${carWashes}/${foreign.id}`)
    .set(me.session)
    .send({ location: 'Not mine' })
    .expect(404);
  await http()
    .get(`${api}/files/${foreign.photo.id}`)
    .set(me.session)
    .expect(404);
  await http().get(`${api}/files/${own.photo.id}`).set(me.session).expect(200);
  const edited = await http()
    .patch(`${carWashes}/${own.id}`)
    .set(me.session)
    .send({ location: 'Bayanan Petron', driverId: other.driver.id })
    .expect(200);
  expect(dataOf(edited.body)).toMatchObject({
    location: 'Bayanan Petron',
    driver: { id: me.driver.id },
  });
});

it('lets an officer record for any active driver, filter, and edit with an audit (TC-32.1)', async () => {
  const [first, second] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const [driver, inactive, replacement] = await Promise.all([
    createDriver(prisma),
    createDriver(prisma, { isActive: false }),
    createDriver(prisma),
  ]);
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  const missing = await record(officer, await washBody(officer, first)).expect(
    400,
  );
  expect(errorOf(missing.body)).toMatchObject({
    code: 'VALIDATION_FAILED',
    details: [{ field: 'driverId' }],
  });
  const refused = await record(
    officer,
    await washBody(officer, first, { driverId: inactive.id }),
  ).expect(422);
  expect(errorOf(refused.body).code).toBe('DRIVER_INACTIVE');
  const created = dataOf(
    (
      await record(
        officer,
        await washBody(officer, first, {
          driverId: driver.id,
          washDate: '2026-11-02',
        }),
      ).expect(201)
    ).body,
  ) as CarWashBody;
  await record(
    officer,
    await washBody(officer, second, {
      driverId: driver.id,
      washDate: '2026-11-20',
    }),
  ).expect(201);

  const ids = async (query: Record<string, string>) => {
    const response = await http()
      .get(carWashes)
      .set(officer)
      .query({ driverId: driver.id, ...query })
      .expect(200);
    return (dataOf(response.body) as CarWashBody[]).map(({ id }) => id);
  };
  expect(await ids({ vehicleId: first.id })).toEqual([created.id]);
  expect(await ids({ from: '2026-11-01', to: '2026-11-10' })).toEqual([
    created.id,
  ]);
  expect(await ids({})).toHaveLength(2);

  const newPhoto = await uploadPhoto(officer);
  const edited = await http()
    .patch(`${carWashes}/${created.id}`)
    .set(officer)
    .send({ driverId: replacement.id, photoFileId: newPhoto })
    .expect(200);
  expect(dataOf(edited.body)).toMatchObject({
    driver: { id: replacement.id },
    photo: { id: newPhoto },
  });
  const entry = await prisma.auditLog.findFirst({
    where: { entityId: created.id, action: 'car_wash.updated' },
    select: { changes: true },
  });
  expect(entry?.changes).toMatchObject({
    driverId: { from: driver.id, to: replacement.id },
  });
});

it('has no delete endpoint (TC-BR-16)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin();
  const created = dataOf(
    (await record(session, await washBody(session, vehicle)).expect(201)).body,
  ) as CarWashBody;
  await http()
    .delete(`${carWashes}/${created.id}`)
    .set(await sessionFor('ADMIN'))
    .expect(404);
});

it('replays a repeated Idempotency-Key and saves one car wash (TC-IDEM-01)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin();
  const key = randomUUID();
  const body = await washBody(session, vehicle);
  const first = await record(session, body)
    .set('Idempotency-Key', key)
    .expect(201);
  const again = await record(session, body)
    .set('Idempotency-Key', key)
    .expect(201);
  expect(again.body).toEqual(first.body);
  await expect(
    prisma.carWash.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);
});

it('replays an online wash resent from the Outbox, and refuses other data (TC-IDEM-02)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin();
  const key = randomUUID();
  const body = await washBody(session, vehicle);
  const send = (json: Record<string, unknown>) =>
    record(session, json).set('Idempotency-Key', key);
  const first = await send(body).expect(201);
  const resent = await send({
    ...body,
    washDate: '2026-11-01',
    capturedAt: new Date().toISOString(),
  }).expect(201);
  expect(resent.body).toEqual(first.body);
  const refused = await send({ ...body, location: 'Another yard' }).expect(422);
  expect(errorOf(refused.body).code).toBe('IDEMPOTENCY_KEY_REUSED');
});

const KEY_TTL_MS = 8 * 24 * 60 * 60 * 1_000;
const threeMinutesAgo = () => new Date(Date.now() + KEY_TTL_MS - 3 * 60_000);

it('refuses a repeat while its request is fresh, and takes over one abandoned for minutes (TC-42.7)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session, user } = await driverLogin();
  const key = randomUUID();
  const body = await washBody(session, vehicle);
  const claim = await prisma.idempotencyKey.create({
    data: {
      userId: user.id,
      key,
      method: 'POST',
      path: carWashes,
      expiresAt: new Date(Date.now() + KEY_TTL_MS),
    },
  });
  const send = () => record(session, body).set('Idempotency-Key', key);
  const fresh = await send().expect(409);
  expect(errorOf(fresh.body).code).toBe('IDEMPOTENCY_IN_PROGRESS');

  await prisma.idempotencyKey.update({
    where: { id: claim.id },
    data: { expiresAt: threeMinutesAgo() },
  });
  const saved = await send().expect(201);
  const again = await send().expect(201);
  expect(again.body).toEqual(saved.body);
  await expect(
    prisma.carWash.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);
});

it('saves one record when the abandoned request is in fact still running (TC-42.7)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session, user } = await driverLogin();
  const key = randomUUID();
  const body = await washBody(session, vehicle);
  const send = () => record(session, body).set('Idempotency-Key', key).then();
  const where = { userId_key: { userId: user.id, key } };

  const requests = await prisma.$transaction(async (tx) => {
    // Holds both saves at the vehicle until the takeover has happened.
    await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${vehicle.id}::uuid FOR UPDATE`;
    const first = send();
    const old = await vi.waitFor(
      () =>
        prisma.idempotencyKey.update({
          where,
          data: { expiresAt: threeMinutesAgo() },
        }),
      { timeout: 5_000 },
    );
    const second = send();
    await vi.waitFor(
      async () => {
        const current = await prisma.idempotencyKey.findUnique({ where });
        expect(current && current.id !== old.id).toBe(true);
      },
      { timeout: 5_000 },
    );
    return [first, second];
  });
  const [first, second] = await Promise.all(requests);

  expect(first.status).toBe(409);
  expect(second.status).toBe(201);
  const washes = await prisma.carWash.findMany({
    where: { vehicleId: vehicle.id },
  });
  expect(washes.map(({ id }) => id)).toEqual([
    (dataOf(second.body) as CarWashBody).id,
  ]);
});

it('replays the result of an old request that commits during the takeover (TC-42.7)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session, user } = await driverLogin();
  const key = randomUUID();
  const body = await washBody(session, vehicle);
  const { id } = await prisma.idempotencyKey.create({
    data: {
      userId: user.id,
      key,
      method: 'POST',
      path: carWashes,
      expiresAt: threeMinutesAgo(),
    },
  });
  const retry = await prisma.$transaction(async (tx) => {
    const [connection] = await tx.$queryRaw<
      { pid: number }[]
    >`SELECT pg_backend_pid() AS pid`;
    await tx.idempotencyKey.update({
      where: { id },
      data: { statusCode: 201, responseBody: { id: 'first-result' } },
    });
    const sent = record(session, body).set('Idempotency-Key', key).then();
    await vi.waitFor(
      async () => {
        const blocked = await prisma.$queryRaw<unknown[]>`
        SELECT 1 FROM pg_stat_activity
        WHERE ${connection.pid}::integer = ANY (pg_blocking_pids(pid))`;
        expect(blocked).not.toEqual([]);
      },
      { timeout: 5_000 },
    );
    return [sent];
  });
  const response = await retry[0];
  expect(response.status).toBe(201);
  expect(dataOf(response.body)).toEqual({ id: 'first-result' });
  await expect(
    prisma.carWash.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(0);
});

it('sets the wash date from the capture time, in Manila (TC-42.3)', async () => {
  clockNow = new Date('2026-12-08T04:00:00.000Z');
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin();
  // 01:30 on 8 December in Manila is still 7 December in UTC.
  const response = await record(
    session,
    await washBody(session, vehicle, {
      capturedAt: '2026-12-07T17:30:00.000Z',
    }),
  ).expect(201);
  expect(dataOf(response.body)).toMatchObject({ washDate: '2026-12-08' });
});

it('refuses a capture time over 7 days old (TC-42.3)', async () => {
  clockNow = new Date('2026-12-08T04:00:00.000Z');
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin();
  const response = await record(
    session,
    await washBody(session, vehicle, {
      capturedAt: '2026-11-30T03:59:00.000Z',
    }),
  ).expect(422);
  expect(errorOf(response.body)).toMatchObject({
    code: 'CAPTURED_AT_OUT_OF_RANGE',
    details: [{ field: 'capturedAt' }],
  });
});
