import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';
import type {
  LookupValue,
  User,
  UserRole,
} from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { VehicleActivityRegistry } from '#src/vehicles/vehicle-activity.registry.js';
import type { VehicleActivity } from '#src/vehicles/vehicle-status.js';
import { createChecklist } from './factories/checklist.factory.js';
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
const vehicles = '/api/v1/vehicles';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
const activity = new Map<string, VehicleActivity>();
let app: NestExpressApplication;
let passwordHash: string;
let company: LookupValue;
let category: LookupValue;
let department: LookupValue;

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
  [company, category, department] = await Promise.all([
    createLookupValue(prisma, { type: 'VEHICLE_COMPANY' }),
    createLookupValue(prisma, { type: 'VEHICLE_CATEGORY' }),
    createLookupValue(prisma, { type: 'DEPARTMENT' }),
  ]);
});

beforeEach(async () => {
  activity.clear();
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  // Stands in for assignments and job orders, which register real sources later.
  app.get(VehicleActivityRegistry).register({
    getActivity: (vehicleId) =>
      Promise.resolve(
        activity.get(vehicleId) ?? {
          hasCurrentDriver: false,
          openJobOrderTypes: [],
        },
      ),
  });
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

function companyBody(overrides: Record<string, unknown> = {}) {
  return {
    ownership: 'COMPANY',
    plateNumber: uniquePlate(),
    brand: 'Mitsubishi',
    model: 'L300',
    companyId: company.id,
    categoryId: category.id,
    ...overrides,
  };
}

function personalBody(overrides: Record<string, unknown> = {}) {
  return {
    ownership: 'PERSONAL',
    plateNumber: uniquePlate(),
    brand: 'Toyota',
    model: 'Vios',
    ownerFirstName: 'Example',
    ownerLastName: 'Owner',
    ownerDepartmentId: department.id,
    ...overrides,
  };
}

interface VehicleBody {
  id: string;
  status: string | null;
}

it('returns 401 without a session', async () => {
  await http().get(vehicles).expect(401);
  await http()
    .post(vehicles)
    .set('Origin', origin)
    .send(companyBody())
    .expect(401);
});

it('registers a Company vehicle as Available and audits it (TC-04.1)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const partner = await createLookupValue(prisma, { type: 'PARTNER' });
  const body = companyBody({
    partnerId: partner.id,
    mvNumber: 'MV-1',
    orNumber: 'OR-1',
    hasTopLoad: true,
  });
  const response = await http()
    .post(vehicles)
    .set(session)
    .send(body)
    .expect(201);
  const created = dataOf(response.body) as VehicleBody;
  expect(created).toMatchObject({
    ownership: 'COMPANY',
    plateNumber: body.plateNumber,
    company: { id: company.id, name: company.name },
    category: { id: category.id, name: category.name },
    partner: { id: partner.id, name: partner.name },
    mvNumber: 'MV-1',
    orNumber: 'OR-1',
    hasTopLoad: true,
    owner: null,
    status: 'AVAILABLE',
    manualStatusReason: null,
    currentDriver: null,
    latestOdometer: null,
    compliance: {
      overall: 'MISSING',
      registration: { status: 'MISSING', endDate: null, daysLeft: null },
      insurance: { status: 'MISSING', endDate: null, daysLeft: null },
      topLoad: { status: 'MISSING', endDate: null, daysLeft: null },
    },
  });
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: created.id, action: 'vehicle.created' },
  });
  expect(event.entityType).toBe('Vehicle');
});

it('refuses Has top load on a Personal vehicle (BR-40, TC-04.2)', async () => {
  const session = await sessionFor('ADMIN');
  const created = await http()
    .post(vehicles)
    .set(session)
    .send(personalBody({ hasTopLoad: true }))
    .expect(400);
  const saved = await http()
    .post(vehicles)
    .set(session)
    .send(personalBody())
    .expect(201);
  const { id } = dataOf(saved.body) as VehicleBody;
  const edited = await http()
    .patch(`${vehicles}/${id}`)
    .set(session)
    .send({ hasTopLoad: true })
    .expect(400);
  for (const refused of [created, edited])
    expect(errorOf(refused.body).details).toMatchObject([
      {
        field: 'hasTopLoad',
        message: 'Top load applies only to Company vehicles.',
      },
    ]);
  await http()
    .patch(`${vehicles}/${id}`)
    .set(session)
    .send({ hasTopLoad: false })
    .expect(200);
});

it('registers a Personal vehicle that lists only under Personal (TC-04.2)', async () => {
  const session = await sessionFor('ADMIN');
  const body = personalBody({ ownerMiddleName: 'M' });
  const response = await http()
    .post(vehicles)
    .set(session)
    .send(body)
    .expect(201);
  const created = dataOf(response.body) as VehicleBody;
  expect(created).toMatchObject({
    ownership: 'PERSONAL',
    company: null,
    category: null,
    status: null,
    compliance: null,
    owner: {
      firstName: 'Example',
      middleName: 'M',
      lastName: 'Owner',
      department: { id: department.id, name: department.name },
    },
  });
  const companyList = await http()
    .get(vehicles)
    .set(session)
    .query({ q: body.plateNumber })
    .expect(200);
  expect(dataOf(companyList.body)).toEqual([]);
  const personalList = await http()
    .get(vehicles)
    .set(session)
    .query({ q: body.plateNumber, ownership: 'PERSONAL' })
    .expect(200);
  expect(dataOf(personalList.body)).toMatchObject([{ id: created.id }]);
});

it('refuses a plate already in use, ignoring case, spaces, and dashes (TC-04.3, TC-BR-05)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  await createCompanyVehicle(prisma, { plateNumber: 'AB ' + suffix });
  const created = await http()
    .post(vehicles)
    .set(session)
    .send(companyBody({ plateNumber: 'ab-' + suffix.toLowerCase() }))
    .expect(409);
  expect(errorOf(created.body)).toMatchObject({
    code: 'CONFLICT',
    message: `Plate number already registered to AB ${suffix} (Mitsubishi L300)`,
    details: [{ field: 'plateNumber' }],
  });
  const other = await createCompanyVehicle(prisma);
  const edited = await http()
    .patch(`${vehicles}/${other.id}`)
    .set(session)
    .send({ plateNumber: 'AB' + suffix })
    .expect(409);
  expect(errorOf(edited.body).details).toMatchObject([
    { field: 'plateNumber' },
  ]);
  await http()
    .patch(`${vehicles}/${other.id}`)
    .set(session)
    .send({ plateNumber: other.plateNumber.toLowerCase() })
    .expect(200);
});

it('bounds the normalized plate on create and PATCH', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const exact = 'A' + 'ß'.repeat(9) + '1';
  const oversized = exact + '2';
  const failure = await http()
    .post(vehicles)
    .set(session)
    .send(companyBody({ plateNumber: oversized }))
    .expect(400);
  expect(errorOf(failure.body).details).toMatchObject([
    { field: 'plateNumber' },
  ]);
  const created = await http()
    .post(vehicles)
    .set(session)
    .send(companyBody({ plateNumber: exact }))
    .expect(201);
  const { id } = dataOf(created.body) as VehicleBody;
  const url = `${vehicles}/${id}`;
  const edit = await http()
    .patch(url)
    .set(session)
    .send({ plateNumber: oversized })
    .expect(400);
  expect(errorOf(edit.body).details).toMatchObject([{ field: 'plateNumber' }]);
  await prisma.vehicle.update({
    where: { id },
    data: { plateNumber: oversized },
  });
  await http()
    .patch(url)
    .set(session)
    .send({ plateNumber: oversized, brand: 'Isuzu' })
    .expect(200);
  const corrected = 'B' + exact.slice(1);
  await http()
    .patch(url)
    .set(session)
    .send({ plateNumber: corrected })
    .expect(200);
  await expect(
    prisma.vehicle.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ plateKey: corrected.toUpperCase() });
});

it('checks lookup types and active values on save', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const inactive = await createLookupValue(prisma, {
    type: 'VEHICLE_CATEGORY',
    isActive: false,
  });
  const wrongType = await http()
    .post(vehicles)
    .set(session)
    .send(companyBody({ categoryId: department.id }))
    .expect(422);
  expect(errorOf(wrongType.body)).toMatchObject({
    code: 'LOOKUP_TYPE_MISMATCH',
    details: [{ field: 'categoryId' }],
  });
  const deactivated = await http()
    .post(vehicles)
    .set(session)
    .send(companyBody({ categoryId: inactive.id }))
    .expect(422);
  expect(errorOf(deactivated.body).code).toBe('INACTIVE_REFERENCE');
  const kept = await createCompanyVehicle(prisma, { categoryId: inactive.id });
  await http()
    .patch(`${vehicles}/${kept.id}`)
    .set(session)
    .send({ categoryId: inactive.id, model: 'L300 FB' })
    .expect(200);
});

// Bodies are built inside the test, after beforeAll has created the lookups.
it.each([
  [
    'a Company vehicle without a category',
    () => companyBody({ categoryId: undefined }),
  ],
  [
    'owner fields on a Company vehicle',
    () => companyBody({ ownerFirstName: 'X' }),
  ],
  [
    'company fields on a Personal vehicle',
    () => personalBody({ companyId: randomUUID() }),
  ],
  [
    'a Personal vehicle without a department',
    () => personalBody({ ownerDepartmentId: undefined }),
  ],
  [
    'two first registrations',
    () => {
      const period = {
        type: 'REGISTRATION',
        referenceNumber: 'R',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        documentFileId: randomUUID(),
        crDocumentFileId: randomUUID(),
      };
      return companyBody({ initialPeriods: [period, period] });
    },
  ],
  [
    'initial periods on a Personal vehicle',
    () => personalBody({ initialPeriods: [] }),
  ],
  ['a one-character plate', () => companyBody({ plateNumber: 'A' })],
  ['an unknown ownership', () => companyBody({ ownership: 'LEASED' })],
])('rejects %s', async (_case, body) => {
  const session = await sessionFor('FLEET_OFFICER');
  const response = await http()
    .post(vehicles)
    .set(session)
    .send(body())
    .expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it('edits a vehicle and audits before and after values (TC-05.1)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const response = await http()
    .patch(`${vehicles}/${vehicle.id}`)
    .set(session)
    .send({ model: 'L300 FB', mvNumber: 'MV-9' })
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    model: 'L300 FB',
    mvNumber: 'MV-9',
  });
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: vehicle.id, action: 'vehicle.updated' },
  });
  expect(event.changes).toMatchObject({
    model: { from: 'L300', to: 'L300 FB' },
    mvNumber: { from: null, to: 'MV-9' },
  });
});

it.each([
  { ownership: 'PERSONAL' },
  { ownerFirstName: 'Example' },
  { companyId: null },
])(
  'refuses ownership changes and other-ownership fields on edit %j (TC-05.2)',
  async (body) => {
    const session = await sessionFor('FLEET_OFFICER');
    const vehicle = await createCompanyVehicle(prisma);
    const response = await http()
      .patch(`${vehicles}/${vehicle.id}`)
      .set(session)
      .send(body)
      .expect(400);
    expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
  },
);

it('refuses company fields when editing a Personal vehicle', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const created = await http()
    .post(vehicles)
    .set(session)
    .send(personalBody())
    .expect(201);
  const { id } = dataOf(created.body) as VehicleBody;
  await http()
    .patch(`${vehicles}/${id}`)
    .set(session)
    .send({ mvNumber: 'MV-1' })
    .expect(400);
  await http()
    .patch(`${vehicles}/${id}`)
    .set(session)
    .send({ ownerLastName: 'Renamed' })
    .expect(200);
});

it('sets a manual status that overrides the derived one until cleared (TC-07.4)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  activity.set(vehicle.id, { hasCurrentDriver: true, openJobOrderTypes: [] });
  const set = await http()
    .put(`${vehicles}/${vehicle.id}/manual-status`)
    .set(session)
    .send({ status: 'OUT_OF_SERVICE', reason: 'Waiting for parts' })
    .expect(200);
  expect(dataOf(set.body)).toMatchObject({
    status: 'OUT_OF_SERVICE',
    manualStatusReason: 'Waiting for parts',
  });
  const cleared = await http()
    .delete(`${vehicles}/${vehicle.id}/manual-status`)
    .set(session)
    .expect(200);
  expect(dataOf(cleared.body)).toMatchObject({
    status: 'ASSIGNED',
    manualStatusReason: null,
  });
  const actions = await prisma.auditLog.findMany({
    where: { entityId: vehicle.id },
    select: { action: true },
  });
  expect(actions.map(({ action }) => action).sort()).toEqual([
    'vehicle.manual_status_cleared',
    'vehicle.manual_status_set',
  ]);
});

it('refuses to dispose a vehicle with open work', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  activity.set(vehicle.id, {
    hasCurrentDriver: false,
    openJobOrderTypes: ['REPAIR'],
  });
  const response = await http()
    .put(`${vehicles}/${vehicle.id}/manual-status`)
    .set(session)
    .send({ status: 'DISPOSED', reason: 'Sold' })
    .expect(422);
  expect(errorOf(response.body).code).toBe('VEHICLE_HAS_OPEN_WORK');
  await http()
    .put(`${vehicles}/${vehicle.id}/manual-status`)
    .set(session)
    .send({ status: 'FOR_DISPOSAL', reason: 'After repair' })
    .expect(200);
});

it('refuses to dispose a vehicle on an open trip until the trip ends (AC-07.6)', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const [vehicle, driver, { id: createdById }] = await Promise.all([
    createCompanyVehicle(prisma),
    createDriver(prisma),
    createUser(prisma),
  ]);
  const { id, odometerIn } = await createChecklist(
    prisma,
    { driverId: driver.id, createdById },
    { vehicleId: vehicle.id },
  );
  const setStatus = (status: string) =>
    http()
      .put(`${vehicles}/${vehicle.id}/manual-status`)
      .set(session)
      .send({ status, reason: 'Sold' });
  const refused = await setStatus('DISPOSED').expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'VEHICLE_HAS_OPEN_WORK',
    message: expect.stringContaining('an open trip') as string,
  });
  await setStatus('FOR_DISPOSAL').expect(200);
  const { id: odometerOutPhotoId } = await createFile(prisma, createdById, {
    category: 'ODOMETER_PHOTO',
  });
  await prisma.checklist.update({
    where: { id },
    data: {
      status: 'COMPLETED',
      odometerOutPhotoId,
      odometerOut: odometerIn.plus(10),
      distance: 10,
      completedAt: new Date(),
    },
  });
  await setStatus('DISPOSED').expect(200);
});

it('refuses a manual status on a Personal vehicle or without a reason', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  const created = await http()
    .post(vehicles)
    .set(session)
    .send(personalBody())
    .expect(201);
  const { id } = dataOf(created.body) as VehicleBody;
  const personal = await http()
    .put(`${vehicles}/${id}/manual-status`)
    .set(session)
    .send({ status: 'OUT_OF_SERVICE', reason: 'Broken' })
    .expect(422);
  expect(errorOf(personal.body).code).toBe('VEHICLE_NOT_COMPANY');
  const vehicle = await createCompanyVehicle(prisma);
  await http()
    .put(`${vehicles}/${vehicle.id}/manual-status`)
    .set(session)
    .send({ status: 'OUT_OF_SERVICE', reason: ' ' })
    .expect(400);
});

it('leaves Disposed vehicles out of pickers (TC-07.5)', async () => {
  const session = await sessionFor('VIEWER');
  const brand = 'Brand ' + randomUUID();
  const disposed = await createCompanyVehicle(prisma, {
    brand,
    manualStatus: 'DISPOSED',
    manualStatusReason: 'Sold',
  });
  const usable = await createCompanyVehicle(prisma, { brand });
  const picker = await http()
    .get(vehicles)
    .set(session)
    .query({ q: brand, isDisposed: 'false' })
    .expect(200);
  expect(dataOf(picker.body)).toMatchObject([{ id: usable.id }]);
  const all = await http()
    .get(vehicles)
    .set(session)
    .query({ q: brand })
    .expect(200);
  expect(
    (dataOf(all.body) as VehicleBody[]).map(({ id }) => id).sort(),
  ).toEqual([disposed.id, usable.id].sort());
});

it('filters by effective status, lookups, and search, and stays paginated (TC-08.1)', async () => {
  const session = await sessionFor('VIEWER');
  const brand = 'Brand ' + randomUUID();
  const out = await createCompanyVehicle(prisma, {
    brand,
    model: 'Alpha',
    manualStatus: 'OUT_OF_SERVICE',
    manualStatusReason: 'Broken',
  });
  const first = await createCompanyVehicle(prisma, {
    brand,
    model: 'Bravo',
    plateNumber: `A ${uniquePlate()}`,
  });
  const second = await createCompanyVehicle(prisma, {
    brand,
    model: 'Charlie',
    plateNumber: `B ${uniquePlate()}`,
  });
  const available = await http()
    .get(vehicles)
    .set(session)
    .query({
      q: brand,
      status: 'AVAILABLE',
      sort: 'brand:asc',
      pageSize: 1,
      page: 2,
    })
    .expect(200);
  expect(available.body).toMatchObject({
    meta: { page: 2, pageSize: 1, totalItems: 2, totalPages: 2 },
  });
  expect(dataOf(available.body)).toMatchObject([{ id: second.id }]);
  const firstPage = await http()
    .get(vehicles)
    .set(session)
    .query({ q: brand, status: 'AVAILABLE', sort: 'brand:asc', pageSize: 1 })
    .expect(200);
  expect(firstPage.body).toMatchObject({
    data: [{ id: first.id }],
    meta: { page: 1, pageSize: 1, totalItems: 2, totalPages: 2 },
  });
  for (const page of [10_000, 21_474_838, Number.MAX_SAFE_INTEGER]) {
    const result = await http()
      .get(vehicles)
      .set(session)
      .query({ q: brand, status: 'AVAILABLE', page, pageSize: 100 })
      .expect(200);
    expect(result.body).toEqual({
      data: [],
      meta: { page, pageSize: 100, totalItems: 2, totalPages: 1 },
    });
  }
  const invalid = await http()
    .get(vehicles)
    .set(session)
    .query({ page: '9007199254740992' })
    .expect(400);
  expect(errorOf(invalid.body).code).toBe('VALIDATION_FAILED');
  const outList = await http()
    .get(vehicles)
    .set(session)
    .query({ q: brand, status: 'OUT_OF_SERVICE' })
    .expect(200);
  expect(dataOf(outList.body)).toMatchObject([{ id: out.id }]);
  const byCategory = await http()
    .get(vehicles)
    .set(session)
    .query({ categoryId: first.categoryId, companyId: first.companyId })
    .expect(200);
  expect(dataOf(byCategory.body)).toMatchObject([{ id: first.id }]);
  const byPlate = await http()
    .get(vehicles)
    .set(session)
    .query({ q: second.plateNumber.toLowerCase().replace(' ', '-') })
    .expect(200);
  expect(dataOf(byPlate.body)).toMatchObject([{ id: second.id }]);
});

it.each([
  { pageSize: 101 },
  { status: 'BROKEN' },
  { sort: 'model:asc' },
  { isDisposed: 'maybe' },
  { compliance: 'GOOD' },
])('rejects an invalid list query %j', async (query) => {
  const session = await sessionFor('VIEWER');
  await http().get(vehicles).set(session).query(query).expect(400);
});

it('returns 404 for an unknown vehicle', async () => {
  const session = await sessionFor('FLEET_OFFICER');
  await http().get(`${vehicles}/${randomUUID()}`).set(session).expect(404);
  await http()
    .patch(`${vehicles}/${randomUUID()}`)
    .set(session)
    .send({ model: 'X' })
    .expect(404);
});

it.each(['MAINTENANCE_OFFICER', 'VIEWER', 'DRIVER'] as const)(
  'forbids %s from changing vehicles',
  async (role) => {
    const session = await sessionFor(role);
    const vehicle = await createCompanyVehicle(prisma);
    await http().post(vehicles).set(session).send(companyBody()).expect(403);
    await http()
      .patch(`${vehicles}/${vehicle.id}`)
      .set(session)
      .send({ model: 'X' })
      .expect(403);
    await http()
      .put(`${vehicles}/${vehicle.id}/manual-status`)
      .set(session)
      .send({ status: 'OUT_OF_SERVICE', reason: 'X' })
      .expect(403);
    await http()
      .delete(`${vehicles}/${vehicle.id}/manual-status`)
      .set(session)
      .expect(403);
  },
);

// The assigned-vehicle-only case needs assignments (T-2.x); until then a Driver has no vehicle rule.
it('gives a Driver without an assigned vehicle no vehicle access', async () => {
  const session = await sessionFor('DRIVER');
  const vehicle = await createCompanyVehicle(prisma);
  await http().get(vehicles).set(session).expect(403);
  await http().get(`${vehicles}/${vehicle.id}`).set(session).expect(403);
  await http()
    .get(`${vehicles}/${vehicle.id}/history`)
    .set(session)
    .expect(403);
});

it('lists a vehicle change history for office roles', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await http()
    .patch(`${vehicles}/${vehicle.id}`)
    .set(fleet)
    .send({ model: 'L300 FB' })
    .expect(200);
  const viewer = await sessionFor('VIEWER');
  const response = await http()
    .get(`${vehicles}/${vehicle.id}/history`)
    .set(viewer)
    .expect(200);
  expect(response.body).toMatchObject({
    data: [
      {
        action: 'vehicle.updated',
        actor: { name: 'Test User' },
        description: 'Changed model from L300 to L300 FB',
        changes: [{ field: 'model', from: 'L300', to: 'L300 FB' }],
      },
    ],
    meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
  });
  await http()
    .get(`${vehicles}/${randomUUID()}/history`)
    .set(viewer)
    .expect(404);
});

it('database CHECKs reject invalid Company vehicle rows (TC-DB-02)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { id } = vehicle;
  await expect(
    prisma.$executeRaw`UPDATE vehicles SET owner_first_name = 'X' WHERE id = ${id}::uuid`,
  ).rejects.toThrow(/check constraint/i);
  await expect(
    prisma.$executeRaw`UPDATE vehicles SET category_id = NULL WHERE id = ${id}::uuid`,
  ).rejects.toThrow(/check constraint/i);
  await expect(
    prisma.$executeRaw`UPDATE vehicles SET manual_status = 'DISPOSED' WHERE id = ${id}::uuid`,
  ).rejects.toThrow(/check constraint/i);
});

it('database CHECKs reject company fields on a Personal vehicle (TC-DB-02)', async () => {
  await expect(
    prisma.vehicle.create({
      data: {
        ownership: 'PERSONAL',
        plateNumber: 'X',
        plateKey: uniquePlate(),
        brand: 'B',
        model: 'M',
        ownerFirstName: 'A',
        ownerLastName: 'B',
        ownerDepartmentId: department.id,
        companyId: company.id,
      },
    }),
  ).rejects.toThrow(/check constraint/i);
});
