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
import { CLOCK } from '#src/common/clock.js';
import { configureApp } from '#src/configure-app.js';
import type {
  LookupValue,
  User,
  UserRole,
  Vehicle,
} from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createDriver } from './factories/driver.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const api = '/api/v1';
const fuel = api + '/fuel-entries';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
// Midnight in Manila on 30 Nov 2026; UTC is still on the previous day.
const NOW = new Date('2026-11-29T16:00:00.000Z');
let app: NestExpressApplication;
let passwordHash: string;
let station: LookupValue;
let department: LookupValue;
let siteArea: LookupValue;
let container: LookupValue;

type Session = { Cookie: string; 'X-CSRF-Token': string };
interface FuelBody {
  id: string;
  odometer: string | null;
  pricePerLiter: { amount: string; currency: string };
  salesInvoice: string | null;
  [field: string]: unknown;
}

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
  [station, department, siteArea, container] = await Promise.all([
    createLookupValue(prisma, { type: 'FUEL_STATION' }),
    createLookupValue(prisma, { type: 'DEPARTMENT' }),
    createLookupValue(prisma, { type: 'SITE_AREA' }),
    createLookupValue(prisma, { type: 'CONTAINER' }),
  ]);
});

beforeEach(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CLOCK)
    .useValue(() => NOW)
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

function vehicleBody(
  vehicle: Vehicle,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    purchaseDate: '2026-11-10',
    consumerType: 'VEHICLE',
    vehicleId: vehicle.id,
    odometer: '1000.0',
    poNumber: 'PO-' + randomUUID().slice(0, 8),
    poAmount: '2000.00',
    actualAmount: '1985.40',
    liters: '38.250',
    fuelStationId: station.id,
    departmentId: department.id,
    siteAreaId: siteArea.id,
    ...overrides,
  };
}

function record(session: Session, body: Record<string, unknown>) {
  return http().post(fuel).set(session).send(body);
}

it('returns 401 without a session', async () => {
  await http().get(fuel).expect(401);
  await http().post(fuel).set('Origin', origin).send({}).expect(401);
});

it('accepts a purchase on Manila today and reports tomorrow or year zero on the date field', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const created = await record(
    session,
    vehicleBody(vehicle, {
      purchaseDate: '2026-11-30',
      actualAmount: '9999999999999999.99',
      liters: '0.008',
      confirmWarnings: ['FUEL_PRICE_UNUSUAL', 'FUEL_ABOVE_PO'],
    }),
  ).expect(201);
  const entry = dataOf(created.body) as FuelBody;
  expect(entry.pricePerLiter.amount).toBe('1249999999999999998.75');
  const url = `${fuel}/${entry.id}`;
  for (const purchaseDate of ['2026-12-01', '0000-01-01', '9999-12-31']) {
    const create = await record(
      session,
      vehicleBody(vehicle, { purchaseDate }),
    ).expect(400);
    const edit = await http()
      .patch(url)
      .set(session)
      .send({ purchaseDate })
      .expect(400);
    for (const response of [create, edit]) {
      expect(errorOf(response.body).details).toMatchObject([
        { field: 'purchaseDate' },
      ]);
    }
  }
  await expect(
    prisma.fuelEntry.findUniqueOrThrow({ where: { id: entry.id } }),
  ).resolves.toMatchObject({ purchaseDate: new Date('2026-11-30') });
  const historical = await record(
    session,
    vehicleBody(vehicle, {
      purchaseDate: '0001-01-01',
    }),
  ).expect(201);
  expect(dataOf(historical.body)).toMatchObject({ purchaseDate: '0001-01-01' });
  await prisma.fuelEntry.update({
    where: { id: entry.id },
    data: { purchaseDate: new Date('2026-12-01') },
  });
  await http()
    .patch(url)
    .set(session)
    .send({ note: 'Legacy entry' })
    .expect(200);
  await http()
    .patch(url)
    .set(session)
    .send({ purchaseDate: '2026-11-30' })
    .expect(200);
});

it('keeps a concurrent odometer correction when saving only the note', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const created = await record(session, vehicleBody(vehicle)).expect(201);
  const { id } = dataOf(created.body) as FuelBody;
  const { pending } = await prisma.$transaction(async (tx) => {
    const [connection] = await tx.$queryRaw<{ pid: number }[]>`
      SELECT pg_backend_pid() AS pid
    `;
    await tx.fuelEntry.update({ where: { id }, data: { odometer: '1015.0' } });
    const pending = http()
      .patch(`${fuel}/${id}`)
      .set(session)
      .send({ note: 'Updated after the correction' })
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

  expect(dataOf((await pending).body)).toMatchObject({
    note: 'Updated after the correction',
    odometer: '1015.0',
  });
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: id, action: 'fuel_entry.updated' },
  });
  expect(event.changes).toMatchObject({
    note: { from: null, to: 'Updated after the correction' },
  });
  expect(event.changes).not.toHaveProperty('odometer');
});

it('records a vehicle fill-up with price per liter and feeds the latest odometer (TC-14.1, TC-14.6)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const [vehicle, driver] = await Promise.all([
    createCompanyVehicle(prisma),
    createDriver(prisma, { firstName: 'Juan', lastName: 'Cruz' }),
  ]);
  const response = await record(
    session,
    vehicleBody(vehicle, {
      driverId: driver.id,
      salesInvoice: 'SI-1',
      note: 'Full tank',
    }),
  ).expect(201);
  expect(dataOf(response.body)).toMatchObject({
    purchaseDate: '2026-11-10',
    consumerType: 'VEHICLE',
    vehicle: { id: vehicle.id, plateNumber: vehicle.plateNumber },
    container: null,
    odometer: '1000.0',
    poAmount: { amount: '2000.00', currency: 'PHP' },
    actualAmount: { amount: '1985.40', currency: 'PHP' },
    liters: '38.250',
    pricePerLiter: { amount: '51.91', currency: 'PHP' },
    salesInvoice: 'SI-1',
    fuelStation: { id: station.id },
    department: { id: department.id },
    siteArea: { id: siteArea.id },
    driver: { id: driver.id, name: 'Juan Cruz' },
    note: 'Full tank',
  });
  const view = await http()
    .get(`${api}/vehicles/${vehicle.id}`)
    .set(session)
    .expect(200);
  expect(dataOf(view.body)).toMatchObject({ latestOdometer: '1000.0' });
});

it('records fuel for a container without an odometer', async () => {
  const session = await sessionFor('ADMIN');
  const response = await record(session, {
    ...vehicleBody({ id: randomUUID() } as Vehicle),
    consumerType: 'CONTAINER',
    vehicleId: null,
    odometer: null,
    containerId: container.id,
  }).expect(201);
  expect(dataOf(response.body)).toMatchObject({
    consumerType: 'CONTAINER',
    vehicle: null,
    container: { id: container.id },
    odometer: null,
  });
});

it('requires the odometer for a vehicle (TC-14.2)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const response = await record(
    session,
    vehicleBody(vehicle, { odometer: null }),
  ).expect(400);
  expect(errorOf(response.body).details).toEqual([
    expect.objectContaining({ field: 'odometer' }),
  ]);
});

it.each([
  ['zero liters', { liters: '0' }],
  ['negative amount', { actualAmount: '-5.00' }],
  ['zero PO amount', { poAmount: '0.00' }],
  ['too many decimals', { actualAmount: '10.005' }],
])('refuses %s (TC-14.5)', async (_case, overrides) => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const response = await record(
    session,
    vehicleBody(vehicle, overrides),
  ).expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it('keeps each reading between its neighbors (TC-14.3)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await record(session, vehicleBody(vehicle, { odometer: '1000' })).expect(201);
  await record(
    session,
    vehicleBody(vehicle, { purchaseDate: '2026-11-20', odometer: '1800' }),
  ).expect(201);

  const below = await record(
    session,
    vehicleBody(vehicle, { purchaseDate: '2026-11-25', odometer: '1799.9' }),
  ).expect(422);
  expect(errorOf(below.body)).toMatchObject({
    code: 'ODOMETER_BELOW_PREVIOUS',
    message: 'The previous reading is 1,800.0 km on 20 Nov 2026.',
  });
  const above = await record(
    session,
    vehicleBody(vehicle, { purchaseDate: '2026-11-15', odometer: '1900' }),
  ).expect(422);
  expect(errorOf(above.body)).toMatchObject({
    code: 'ODOMETER_ABOVE_NEXT',
    message: 'The next reading is 1,800.0 km on 20 Nov 2026.',
  });
  await record(
    session,
    vehicleBody(vehicle, { purchaseDate: '2026-11-15', odometer: '1500' }),
  ).expect(201);
  // Same day: later entries can't go below the earlier one.
  await record(
    session,
    vehicleBody(vehicle, { purchaseDate: '2026-11-20', odometer: '1700' }),
  ).expect(422);
});

it('asks to confirm a jump of more than 2,000 km and accepts only that code (TC-14.4, TC-CONF-01)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await record(session, vehicleBody(vehicle, { odometer: '1000' })).expect(201);
  const body = vehicleBody(vehicle, {
    purchaseDate: '2026-11-12',
    odometer: '3000.1',
  });
  const warned = await record(session, body).expect(422);
  expect(errorOf(warned.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [{ field: 'odometer', code: 'ODOMETER_JUMP' }],
  });
  await record(session, {
    ...body,
    confirmWarnings: ['LICENSE_EXPIRED'],
  }).expect(422);
  await record(session, { ...body, confirmWarnings: ['ODOMETER_JUMP'] }).expect(
    201,
  );
});

it('asks once about every unusual amount, on create and on edits that change it (TC-14.7, TC-14.8)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await record(session, vehicleBody(vehicle)).expect(201);
  const body = vehicleBody(vehicle, {
    odometer: '3500',
    liters: '3.825',
    actualAmount: '2300.00',
  });
  const warned = await record(session, body).expect(422);
  expect(errorOf(warned.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [
      { field: 'odometer', code: 'ODOMETER_JUMP' },
      { field: 'liters', code: 'FUEL_PRICE_UNUSUAL' },
      { field: 'actualAmount', code: 'FUEL_ABOVE_PO' },
    ],
  });
  const saved = await record(session, {
    ...body,
    confirmWarnings: ['ODOMETER_JUMP', 'FUEL_PRICE_UNUSUAL', 'FUEL_ABOVE_PO'],
  }).expect(201);

  const { id } = dataOf(saved.body) as FuelBody;
  const edit = (json: object) =>
    http().patch(`${fuel}/${id}`).set(session).send(json);
  await edit({ note: 'Same amounts', actualAmount: '2300.00' }).expect(200);
  const lower = await edit({ poAmount: '1000.00' }).expect(422);
  expect(errorOf(lower.body).details).toMatchObject([
    { code: 'FUEL_ABOVE_PO' },
  ]);
  await edit({ liters: '38.250', poAmount: '2300.00' }).expect(200);
  const mistyped = await edit({ liters: '382.500' }).expect(422);
  expect(errorOf(mistyped.body).details).toMatchObject([
    { code: 'FUEL_PRICE_UNUSUAL' },
  ]);
  await edit({
    liters: '382.500',
    confirmWarnings: ['FUEL_PRICE_UNUSUAL'],
  }).expect(200);
});

it('refuses a Disposed vehicle and an inactive container (TC-BR-17)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const disposed = await createCompanyVehicle(prisma, {
    manualStatus: 'DISPOSED',
    manualStatusReason: 'Sold',
  });
  const refused = await record(session, vehicleBody(disposed)).expect(422);
  expect(errorOf(refused.body).code).toBe('VEHICLE_DISPOSED');
  const retired = await createLookupValue(prisma, {
    type: 'CONTAINER',
    isActive: false,
  });
  const inactive = await record(session, {
    ...vehicleBody(disposed),
    consumerType: 'CONTAINER',
    vehicleId: null,
    odometer: null,
    containerId: retired.id,
  }).expect(422);
  expect(errorOf(inactive.body).code).toBe('INACTIVE_REFERENCE');
});

it('checks lookup types and unknown references', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const mismatch = await record(
    session,
    vehicleBody(vehicle, { fuelStationId: department.id }),
  ).expect(422);
  expect(errorOf(mismatch.body).code).toBe('LOOKUP_TYPE_MISMATCH');
  await record(
    session,
    vehicleBody(vehicle, { driverId: randomUUID() }),
  ).expect(400);
  await record(session, vehicleBody({ id: randomUUID() } as Vehicle)).expect(
    400,
  );
});

it('adds the invoice later so the entry leaves Missing invoice, and audits edits (TC-15.1, TC-15.2)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const created = dataOf(
    (await record(session, vehicleBody(vehicle)).expect(201)).body,
  ) as FuelBody;
  const missing = async () => {
    const response = await http()
      .get(fuel)
      .set(session)
      .query({ vehicleId: vehicle.id, missingInvoice: 'true' })
      .expect(200);
    return (dataOf(response.body) as FuelBody[]).map(({ id }) => id);
  };
  await expect(missing()).resolves.toEqual([created.id]);
  const updated = await http()
    .patch(`${fuel}/${created.id}`)
    .set(session)
    .send({ salesInvoice: 'SI-778', liters: '40.000' })
    .expect(200);
  expect(dataOf(updated.body)).toMatchObject({
    salesInvoice: 'SI-778',
    liters: '40.000',
    pricePerLiter: { amount: '49.64' },
  });
  await expect(missing()).resolves.toEqual([]);
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: created.id, action: 'fuel_entry.updated' },
  });
  expect(event.changes).toMatchObject({
    salesInvoice: { from: null, to: 'SI-778' },
    liters: { from: '38.250', to: '40.000' },
  });
});

it('applies the neighbor rules to edits', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await record(session, vehicleBody(vehicle, { odometer: '1000' })).expect(201);
  const later = dataOf(
    (
      await record(
        session,
        vehicleBody(vehicle, { purchaseDate: '2026-11-20', odometer: '1200' }),
      ).expect(201)
    ).body,
  ) as FuelBody;
  const response = await http()
    .patch(`${fuel}/${later.id}`)
    .set(session)
    .send({ odometer: '900' })
    .expect(422);
  expect(errorOf(response.body).code).toBe('ODOMETER_BELOW_PREVIOUS');
  // Its own reading doesn't count as a neighbor.
  await http()
    .patch(`${fuel}/${later.id}`)
    .set(session)
    .send({ odometer: '1100' })
    .expect(200);
});

it('filters entries and totals every match, defaulting to the current month (TC-16.1)', async () => {
  const session = await sessionFor('VIEWER');
  const officer = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const tag = 'PO-T' + randomUUID().slice(0, 6);
  for (const [purchaseDate, odometer, liters] of [
    ['2026-10-31', '100', '10.000'],
    ['2026-11-02', '200', '20.500'],
    ['2026-11-03', '300', '30.250'],
  ])
    await record(
      officer,
      vehicleBody(vehicle, {
        purchaseDate,
        odometer,
        liters,
        poNumber: `${tag}-${purchaseDate}`,
        actualAmount: '1000.00',
      }),
    ).expect(201);
  const page = await http()
    .get(fuel)
    .set(session)
    .query({ vehicleId: vehicle.id, pageSize: 1 })
    .expect(200);
  expect(page.body).toMatchObject({
    data: [{ purchaseDate: '2026-11-03' }],
    meta: {
      totalItems: 2,
      totals: {
        liters: '50.750',
        actualAmount: { amount: '2000.00', currency: 'PHP' },
        poAmount: { amount: '4000.00', currency: 'PHP' },
      },
    },
  });
  const search = await http()
    .get(fuel)
    .set(session)
    .query({ q: tag.toLowerCase(), from: '2026-10-01', to: '2026-10-31' })
    .expect(200);
  expect(dataOf(search.body)).toEqual([
    expect.objectContaining({ purchaseDate: '2026-10-31' }),
  ]);
  const sorted = await http()
    .get(fuel)
    .set(session)
    .query({ vehicleId: vehicle.id, sort: 'liters:asc' })
    .expect(200);
  expect(
    (dataOf(sorted.body) as FuelBody[]).map(({ liters }) => liters),
  ).toEqual(['20.500', '30.250']);
  await http()
    .get(fuel)
    .set(session)
    .query({ from: '2026-12-01', to: '2026-11-01' })
    .expect(400);
});

it('refuses an inactive driver as a new choice, and keeps one already on the entry (TC-BR-17)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const [vehicle, driver] = await Promise.all([
    createCompanyVehicle(prisma),
    createDriver(prisma),
  ]);
  const body = vehicleBody(vehicle, { driverId: driver.id });
  const saved = await record(session, body).expect(201);
  await prisma.driver.update({
    where: { id: driver.id },
    data: { isActive: false },
  });
  const refused = await record(session, body).expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'INACTIVE_REFERENCE',
    details: [{ field: 'driverId' }],
  });
  const { id } = dataOf(saved.body) as FuelBody;
  await http()
    .patch(`${fuel}/${id}`)
    .set(session)
    .send({ driverId: driver.id, note: 'Same driver' })
    .expect(200);
});

it('stores an invoice of only spaces as missing (TC-15.1)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const saved = await record(
    session,
    vehicleBody(vehicle, { salesInvoice: '   ' }),
  ).expect(201);
  expect(dataOf(saved.body)).toMatchObject({ salesInvoice: null });
  const { id } = dataOf(saved.body) as FuelBody;
  const edited = await http()
    .patch(`${fuel}/${id}`)
    .set(session)
    .send({ salesInvoice: ' ' })
    .expect(200);
  expect(dataOf(edited.body)).toMatchObject({ salesInvoice: null });
});

it('refuses a used Idempotency-Key with different data, but replays answered warnings and older keys (TC-IDEM-02)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const key = randomUUID();
  const body = vehicleBody(vehicle);
  const send = (json: Record<string, unknown>) =>
    record(session, json).set('Idempotency-Key', key);
  const first = await send(body).expect(201);
  const changed = { ...body, liters: '39.000' };
  const refused = await send(changed).expect(422);
  expect(errorOf(refused.body).code).toBe('IDEMPOTENCY_KEY_REUSED');
  const reordered = Object.fromEntries(Object.entries(body).reverse());
  const again = await send({
    ...reordered,
    confirmWarnings: ['ODOMETER_JUMP'],
  }).expect(201);
  expect(again.body).toEqual(first.body);

  await prisma.idempotencyKey.updateMany({
    where: { key },
    data: { requestHash: null },
  });
  await send(changed).expect(201);
  await expect(
    prisma.fuelEntry.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);
});

it('repeats with the same Idempotency-Key return the first response and save one row (TC-IDEM-01)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const key = randomUUID();
  const body = vehicleBody(vehicle);
  const first = await record(session, body)
    .set('Idempotency-Key', key)
    .expect(201);
  const again = await record(session, body)
    .set('Idempotency-Key', key)
    .expect(201);
  expect(again.body).toEqual(first.body);
  await expect(
    prisma.fuelEntry.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);

  await record(session, body).set('Idempotency-Key', 'not-a-uuid').expect(400);
});

it('frees the key when the first attempt fails, so a corrected retry saves', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const key = randomUUID();
  await record(session, vehicleBody(vehicle, { fuelStationId: department.id }))
    .set('Idempotency-Key', key)
    .expect(422);
  await record(session, vehicleBody(vehicle))
    .set('Idempotency-Key', key)
    .expect(201);
});

it('saves one row when the same key races itself', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const key = randomUUID();
  const body = vehicleBody(vehicle);
  const results = await Promise.all([
    record(session, body).set('Idempotency-Key', key),
    record(session, body).set('Idempotency-Key', key),
  ]);
  for (const { status } of results) expect([201, 409]).toContain(status);
  await expect(
    prisma.fuelEntry.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);
});

it('has no delete endpoint (TC-BR-16)', async () => {
  const session = await sessionFor('ADMIN');
  const vehicle = await createCompanyVehicle(prisma);
  const created = dataOf(
    (await record(session, vehicleBody(vehicle)).expect(201)).body,
  ) as FuelBody;
  await http().delete(`${fuel}/${created.id}`).set(session).expect(404);
});

it('returns 404 for an unknown entry', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  await http().get(`${fuel}/${randomUUID()}`).set(session).expect(404);
  await http()
    .patch(`${fuel}/${randomUUID()}`)
    .set(session)
    .send({ note: 'x' })
    .expect(404);
});

it.each([
  ['MAINTENANCE_OFFICER', 403, 403],
  ['VIEWER', 200, 403],
  ['DRIVER', 403, 403],
] as const)('gives %s read %i and write %i', async (role, read, write) => {
  const session = await sessionFor(role);
  const vehicle = await createCompanyVehicle(prisma);
  await http().get(fuel).set(session).expect(read);
  await record(session, vehicleBody(vehicle)).expect(write);
});

it('database CHECKs keep one consumer and positive amounts', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const base = {
    purchaseDate: new Date('2026-11-10T00:00:00Z'),
    poNumber: 'PO-DB',
    poAmount: '10.00',
    actualAmount: '10.00',
    liters: '1.000',
    fuelStationId: station.id,
    departmentId: department.id,
    siteAreaId: siteArea.id,
  };
  await expect(
    prisma.fuelEntry.create({
      data: { ...base, consumerType: 'VEHICLE', vehicleId: vehicle.id },
    }),
  ).rejects.toThrow('fuel_entries_consumer');
  await expect(
    prisma.fuelEntry.create({
      data: {
        ...base,
        consumerType: 'CONTAINER',
        containerId: container.id,
        liters: '0',
      },
    }),
  ).rejects.toThrow('fuel_entries_positive');
});

it('summarizes a vehicle’s fuel for a range with km per liter, defaulting to this month (TC-06.2, TC-06.1)', async () => {
  const officer = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  for (const [purchaseDate, odometer, liters, actualAmount] of [
    ['2026-10-31', '1000', '30.000', '1800.00'],
    ['2026-11-02', '1300', '25.000', '1500.00'],
    ['2026-11-03', '1600', '25.000', '1500.50'],
  ])
    await record(
      officer,
      vehicleBody(vehicle, { purchaseDate, odometer, liters, actualAmount }),
    ).expect(201);
  const expected = {
    from: '2026-11-01',
    to: '2026-11-30',
    fuel: {
      entries: 2,
      liters: '50.000',
      spend: { amount: '3000.50', currency: 'PHP' },
      distance: '600.0',
      kmPerLiter: '12.00',
    },
    maintenance: {
      jobOrders: 0,
      totalCost: { amount: '0.00', currency: 'PHP' },
    },
  };
  const url = `${api}/vehicles/${vehicle.id}/summary`;
  const viewer = await sessionFor('MAINTENANCE_OFFICER');
  const byDefault = await http().get(url).set(viewer).expect(200);
  expect(dataOf(byDefault.body)).toEqual(expected);
  const ranged = await http()
    .get(url)
    .set(officer)
    .query({ from: '2026-11-01', to: '2026-11-30' })
    .expect(200);
  expect(dataOf(ranged.body)).toEqual(expected);

  const profile = await http()
    .get(`${api}/vehicles/${vehicle.id}`)
    .set(officer)
    .expect(200);
  expect(dataOf(profile.body)).toMatchObject({
    status: 'AVAILABLE',
    currentDriver: null,
    latestOdometer: '1600.0',
    compliance: { overall: 'MISSING' },
  });
});

it('shows not enough data for km per liter with fewer than two readings (TC-BR-15)', async () => {
  const officer = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await record(officer, vehicleBody(vehicle)).expect(201);
  const response = await http()
    .get(`${api}/vehicles/${vehicle.id}/summary`)
    .set(officer)
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    fuel: { entries: 1, distance: null, kmPerLiter: null },
  });
});

it('guards the summary: 401, Driver 403, 404, and an inverted range 400', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const url = `${api}/vehicles/${vehicle.id}/summary`;
  await http().get(url).expect(401);
  await http()
    .get(url)
    .set(await sessionFor('DRIVER'))
    .expect(403);
  await http()
    .get(`${api}/vehicles/${randomUUID()}/summary`)
    .set(await sessionFor('VIEWER'))
    .expect(404);
  await http()
    .get(url)
    .set(await sessionFor('VIEWER'))
    .query({ from: '2026-12-01', to: '2026-11-01' })
    .expect(400);
});
