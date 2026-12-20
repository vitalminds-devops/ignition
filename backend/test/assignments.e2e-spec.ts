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
import { AuditService } from '#src/audit/audit.service.js';
import { configureApp } from '#src/configure-app.js';
import type {
  Driver,
  User,
  UserRole,
  Vehicle,
} from '#src/generated/prisma/client.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createDriver } from './factories/driver.factory.js';
import { createUser } from './factories/user.factory.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const api = '/api/v1';
const assignments = api + '/assignments';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
let app: NestExpressApplication;
let passwordHash: string;

type Session = { Cookie: string; 'X-CSRF-Token': string };
interface AssignmentBody {
  id: string;
  driver: { id: string; name: string };
  vehicle: { id: string; plateNumber: string };
  startedAt: string;
  startedBy: { id: string; name: string };
  endedAt: string | null;
  endedBy: { id: string; name: string } | null;
  endReason: string | null;
}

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

async function fleetOfficer(): Promise<{ user: User; session: Session }> {
  const user = await createUser(prisma, {
    role: 'FLEET_OFFICER',
    passwordHash,
    firstName: 'Fleet',
    lastName: 'Officer',
  });
  return { user, session: await signIn(user) };
}

async function sessionFor(role: UserRole): Promise<Session> {
  return signIn(await createUser(prisma, { role, passwordHash }));
}

function assign(
  session: Session,
  driver: Driver,
  vehicle: Vehicle,
  overrides: Record<string, unknown> = {},
) {
  return http()
    .post(assignments)
    .set(session)
    .send({
      driverId: driver.id,
      vehicleId: vehicle.id,
      expectedDriverAssignmentId: null,
      expectedVehicleAssignmentId: null,
      ...overrides,
    });
}

async function statusOf(vehicle: Vehicle): Promise<string> {
  const { derivedStatus } = await prisma.vehicle.findUniqueOrThrow({
    where: { id: vehicle.id },
  });
  return derivedStatus;
}

it('returns 401 without a session', async () => {
  await http().get(assignments).expect(401);
  await http().post(assignments).set('Origin', origin).send({}).expect(401);
});

it('assigns a free driver to a free Company vehicle and marks it Assigned (TC-26.1, TC-07.2)', async () => {
  const { user, session } = await fleetOfficer();
  const [driver, vehicle] = await Promise.all([
    createDriver(prisma, { firstName: 'Juan', lastName: 'Cruz' }),
    createCompanyVehicle(prisma),
  ]);
  const response = await assign(session, driver, vehicle, {
    note: 'Morning route',
  }).expect(201);
  const created = dataOf(response.body) as AssignmentBody;
  expect(created).toMatchObject({
    driver: { id: driver.id, name: 'Juan Cruz' },
    vehicle: { id: vehicle.id, plateNumber: vehicle.plateNumber },
    startedBy: { id: user.id, name: 'Fleet Officer' },
    endedAt: null,
    endedBy: null,
    endReason: null,
  });
  await expect(statusOf(vehicle)).resolves.toBe('ASSIGNED');
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: created.id, action: 'assignment.started' },
  });
  expect(event.metadata).toEqual({ note: 'Morning route' });
  const history = await http()
    .get(`${api}/vehicles/${vehicle.id}/history`)
    .set(session)
    .expect(200);
  expect(dataOf(history.body)).toMatchObject([
    {
      action: 'vehicle.derived_status_changed',
      actor: { id: user.id },
      changes: [{ field: 'derivedStatus', from: 'AVAILABLE', to: 'ASSIGNED' }],
    },
  ]);

  const vehicleView = await http()
    .get(`${api}/vehicles/${vehicle.id}`)
    .set(session)
    .expect(200);
  expect(dataOf(vehicleView.body)).toMatchObject({
    status: 'ASSIGNED',
    currentDriver: { id: driver.id, name: 'Juan Cruz' },
  });
  const driverView = await http()
    .get(`${api}/drivers/${driver.id}`)
    .set(session)
    .expect(200);
  expect(dataOf(driverView.body)).toMatchObject({
    currentVehicle: { id: vehicle.id, plateNumber: vehicle.plateNumber },
  });
  const withVehicle = await http()
    .get(api + '/drivers')
    .set(session)
    .query({ hasVehicle: 'true', pageSize: 100 })
    .expect(200);
  expect(
    (dataOf(withVehicle.body) as { id: string }[]).map(({ id }) => id),
  ).toContain(driver.id);
});

it('transfers a driver in one step and frees the old vehicle (TC-26.2, TC-07.3)', async () => {
  const { session } = await fleetOfficer();
  const plateNumber = randomUUID().replaceAll('-', '').slice(0, 20);
  const note = 'n'.repeat(500);
  const [driver, first, second] = await Promise.all([
    createDriver(prisma),
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma, { plateNumber }),
  ]);
  const old = dataOf(
    (await assign(session, driver, first).expect(201)).body,
  ) as AssignmentBody;
  const oversized = await assign(session, driver, second, {
    expectedDriverAssignmentId: old.id,
    note: note + 'n',
  }).expect(400);
  expect(errorOf(oversized.body).details).toContainEqual(
    expect.objectContaining({ field: 'note' }),
  );
  await expect(statusOf(first)).resolves.toBe('ASSIGNED');
  await expect(statusOf(second)).resolves.toBe('AVAILABLE');
  const response = await assign(session, driver, second, {
    expectedDriverAssignmentId: old.id,
    note,
  }).expect(201);
  expect(dataOf(response.body)).toMatchObject({
    vehicle: { id: second.id },
    endedAt: null,
  });
  const ended = await prisma.assignment.findUniqueOrThrow({
    where: { id: old.id },
  });
  expect(ended.endedAt).not.toBeNull();
  expect(ended.endReason).toBe(`Transferred to ${second.plateNumber}: ${note}`);
  await expect(statusOf(first)).resolves.toBe('AVAILABLE');
  await expect(statusOf(second)).resolves.toBe('ASSIGNED');
});

it('releases a driver with a note and refuses a second release (TC-26.3)', async () => {
  const { user, session } = await fleetOfficer();
  const [driver, vehicle] = await Promise.all([
    createDriver(prisma),
    createCompanyVehicle(prisma),
  ]);
  const current = dataOf(
    (await assign(session, driver, vehicle).expect(201)).body,
  ) as AssignmentBody;
  const url = `${assignments}/${current.id}/end`;
  const note = 'n'.repeat(500);
  const oversized = await http()
    .post(url)
    .set(session)
    .send({ note: note + 'n' })
    .expect(400);
  expect(errorOf(oversized.body).details).toContainEqual(
    expect.objectContaining({ field: 'note' }),
  );
  await expect(statusOf(vehicle)).resolves.toBe('ASSIGNED');
  const nullNote = await http()
    .post(url)
    .set(session)
    .send({ note: 'First\0second' })
    .expect(400);
  expect(errorOf(nullNote.body).details).toMatchObject([{ field: 'note' }]);
  const response = await http()
    .post(url)
    .set(session)
    .send({ note })
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    endedBy: { id: user.id },
    endReason: note,
    endedAt: expect.any(String) as unknown,
  });
  await expect(statusOf(vehicle)).resolves.toBe('AVAILABLE');
  const again = await http().post(url).set(session).send({}).expect(409);
  expect(errorOf(again.body).code).toBe('ASSIGNMENT_CHANGED');
  await http()
    .post(`${assignments}/${randomUUID()}/end`)
    .set(session)
    .send({})
    .expect(404);
});

it('rolls back a transfer when recording its final audit event fails', async () => {
  const { session } = await fleetOfficer();
  const [driver, first, second] = await Promise.all([
    createDriver(prisma),
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const old = dataOf(
    (await assign(session, driver, first).expect(201)).body,
  ) as AssignmentBody;
  const audit = app.get(AuditService);
  const record = audit.record.bind(audit);
  const events = { entityId: { in: [old.id, first.id, second.id] } };
  const before = await prisma.auditLog.findMany({ where: events });
  const fail = vi
    .spyOn(audit, 'record')
    .mockImplementation(async (tx, event) => {
      if (event.action === 'assignment.started')
        throw new Error('Forced audit failure');
      await record(tx, event);
    });
  try {
    await assign(session, driver, second, {
      expectedDriverAssignmentId: old.id,
    }).expect(500);
    expect(fail.mock.calls.map(([, event]) => event.action)).toContain(
      'assignment.ended',
    );
  } finally {
    fail.mockRestore();
  }
  expect(
    await prisma.assignment.findMany({ where: { driverId: driver.id } }),
  ).toMatchObject([{ id: old.id, endedAt: null, endReason: null }]);
  await expect(statusOf(first)).resolves.toBe('ASSIGNED');
  await expect(statusOf(second)).resolves.toBe('AVAILABLE');
  expect(await prisma.auditLog.findMany({ where: events })).toEqual(before);
});

it('refuses a save when the assignment changed after the form opened (TC-26.4)', async () => {
  const { session } = await fleetOfficer();
  const [driver, other, vehicle, spare] = await Promise.all([
    createDriver(prisma),
    createDriver(prisma),
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  await assign(session, other, vehicle).expect(201);
  const stale = await assign(session, driver, vehicle).expect(409);
  expect(errorOf(stale.body)).toMatchObject({
    code: 'ASSIGNMENT_CHANGED',
    message: 'This assignment changed. Refresh and try again.',
  });
  // The driver's own assignment changed too.
  const mine = await assign(session, driver, spare).expect(201);
  const transfer = await assign(session, driver, spare, {
    expectedDriverAssignmentId: null,
  }).expect(409);
  expect(errorOf(transfer.body).code).toBe('ASSIGNMENT_CHANGED');
  expect(mine.status).toBe(201);
});

it('refuses a vehicle that already has a driver (BR-24)', async () => {
  const { session } = await fleetOfficer();
  const [driver, other, vehicle] = await Promise.all([
    createDriver(prisma),
    createDriver(prisma),
    createCompanyVehicle(prisma),
  ]);
  const current = dataOf(
    (await assign(session, other, vehicle).expect(201)).body,
  ) as AssignmentBody;
  const response = await assign(session, driver, vehicle, {
    expectedVehicleAssignmentId: current.id,
  }).expect(422);
  expect(errorOf(response.body).code).toBe('VEHICLE_ALREADY_ASSIGNED');
});

it('asks to confirm an expired license and accepts only that code (TC-26.5, TC-CONF-01)', async () => {
  const { session } = await fleetOfficer();
  const [driver, vehicle] = await Promise.all([
    createDriver(prisma, {
      licenseIssuedOn: new Date('2015-01-01T00:00:00Z'),
      licenseExpiresOn: new Date('2020-01-01T00:00:00Z'),
    }),
    createCompanyVehicle(prisma),
  ]);
  const warned = await assign(session, driver, vehicle).expect(422);
  expect(errorOf(warned.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [
      {
        field: 'driverId',
        code: 'LICENSE_EXPIRED',
        message: "This driver's license expired on 1 Jan 2020.",
      },
    ],
  });
  await assign(session, driver, vehicle, {
    confirmWarnings: ['ODOMETER_JUMP'],
  }).expect(422);
  await assign(session, driver, vehicle, {
    confirmWarnings: ['LICENSE_EXPIRED'],
  }).expect(201);
});

it.each([
  ['an inactive driver', { driver: { isActive: false } }, 'DRIVER_INACTIVE'],
  [
    'a Disposed vehicle',
    { vehicle: { manualStatus: 'DISPOSED', manualStatusReason: 'Sold' } },
    'VEHICLE_DISPOSED',
  ],
] as const)('refuses %s', async (_case, overrides, code) => {
  const { session } = await fleetOfficer();
  const [driver, vehicle] = await Promise.all([
    createDriver(prisma, 'driver' in overrides ? overrides.driver : {}),
    createCompanyVehicle(
      prisma,
      'vehicle' in overrides ? overrides.vehicle : {},
    ),
  ]);
  const response = await assign(session, driver, vehicle).expect(422);
  expect(errorOf(response.body).code).toBe(code);
});

it('refuses a Personal vehicle', async () => {
  const { session } = await fleetOfficer();
  const department = await prisma.lookupValue.create({
    data: {
      type: 'DEPARTMENT',
      name: 'Dept ' + randomUUID().slice(0, 6),
      nameKey: 'dept ' + randomUUID().slice(0, 6),
    },
  });
  const [driver, vehicle] = await Promise.all([
    createDriver(prisma),
    prisma.vehicle.create({
      data: {
        ownership: 'PERSONAL',
        plateNumber: 'P ' + randomUUID().slice(0, 6),
        plateKey: 'P' + randomUUID().slice(0, 6).toUpperCase(),
        brand: 'Toyota',
        model: 'Vios',
        ownerFirstName: 'Staff',
        ownerLastName: 'Owner',
        ownerDepartmentId: department.id,
      },
    }),
  ]);
  const response = await assign(session, driver, vehicle).expect(422);
  expect(errorOf(response.body).code).toBe('VEHICLE_NOT_COMPANY');
});

it('validates the body and unknown references with 400', async () => {
  const { session } = await fleetOfficer();
  const vehicle = await createCompanyVehicle(prisma);
  await http()
    .post(assignments)
    .set(session)
    .send({ driverId: randomUUID(), vehicleId: vehicle.id })
    .expect(400);
  const unknown = await assign(
    session,
    { id: randomUUID() } as Driver,
    vehicle,
  ).expect(400);
  expect(errorOf(unknown.body).details).toEqual([
    expect.objectContaining({ field: 'driverId' }),
  ]);
  await http()
    .post(assignments)
    .set(session)
    .send({
      driverId: randomUUID(),
      vehicleId: vehicle.id,
      expectedDriverAssignmentId: null,
      expectedVehicleAssignmentId: null,
      note: 'x'.repeat(501),
    })
    .expect(400);
});

it('lets only one of two racing assignments for a vehicle win (TC-BR-24)', async () => {
  const { session } = await fleetOfficer();
  const [first, second, vehicle] = await Promise.all([
    createDriver(prisma),
    createDriver(prisma),
    createCompanyVehicle(prisma),
  ]);
  const results = await Promise.all([
    assign(session, first, vehicle),
    assign(session, second, vehicle),
  ]);
  expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
  await expect(
    prisma.assignment.count({
      where: { vehicleId: vehicle.id, endedAt: null },
    }),
  ).resolves.toBe(1);
});

it('database indexes reject a second current assignment per driver and per vehicle (TC-BR-24)', async () => {
  const { user } = await fleetOfficer();
  const [driver, other, vehicle, spare] = await Promise.all([
    createDriver(prisma),
    createDriver(prisma),
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const base = { startedAt: new Date(), startedById: user.id };
  await prisma.assignment.create({
    data: { ...base, driverId: driver.id, vehicleId: vehicle.id },
  });
  await expect(
    prisma.assignment.create({
      data: { ...base, driverId: driver.id, vehicleId: spare.id },
    }),
  ).rejects.toThrow();
  await expect(
    prisma.assignment.create({
      data: { ...base, driverId: other.id, vehicleId: vehicle.id },
    }),
  ).rejects.toThrow();
});

it('deactivating a driver ends their assignment as the officer, with the reason (TC-25.5)', async () => {
  const { user, session } = await fleetOfficer();
  const [driver, vehicle] = await Promise.all([
    createDriver(prisma),
    createCompanyVehicle(prisma),
  ]);
  const current = dataOf(
    (await assign(session, driver, vehicle).expect(201)).body,
  ) as AssignmentBody;
  const response = await http()
    .post(`${api}/drivers/${driver.id}/deactivate`)
    .set(session)
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    isActive: false,
    currentVehicle: null,
  });
  await expect(
    prisma.assignment.findUniqueOrThrow({ where: { id: current.id } }),
  ).resolves.toMatchObject({
    endedById: user.id,
    endReason: 'Driver deactivated',
  });
  await expect(statusOf(vehicle)).resolves.toBe('AVAILABLE');
});

it('lists the history with who assigned and ended each, filterable by driver, vehicle, date, and current (TC-26.6)', async () => {
  const { session } = await fleetOfficer();
  const [driver, first, second] = await Promise.all([
    createDriver(prisma),
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const old = dataOf(
    (await assign(session, driver, first).expect(201)).body,
  ) as AssignmentBody;
  await assign(session, driver, second, {
    expectedDriverAssignmentId: old.id,
  }).expect(201);
  const list = async (query: Record<string, string>) => {
    const response = await http()
      .get(assignments)
      .set(await sessionFor('VIEWER'))
      .query(query)
      .expect(200);
    return dataOf(response.body) as AssignmentBody[];
  };
  const history = await list({ driverId: driver.id });
  expect(history.map(({ vehicle }) => vehicle.id)).toEqual([
    second.id,
    first.id,
  ]);
  expect(history[1]).toMatchObject({
    startedBy: { name: 'Fleet Officer' },
    endedBy: { name: 'Fleet Officer' },
  });
  await expect(
    list({ driverId: driver.id, current: 'true' }),
  ).resolves.toHaveLength(1);
  await expect(list({ vehicleId: first.id })).resolves.toHaveLength(1);
  await expect(
    list({ driverId: driver.id, from: '2000-01-01', to: '2000-12-31' }),
  ).resolves.toEqual([]);
  await http()
    .get(assignments)
    .set(session)
    .query({ from: '2026-12-01', to: '2026-11-01' })
    .expect(400);
});

it.each(['MAINTENANCE_OFFICER', 'VIEWER', 'DRIVER'] as const)(
  'denies assignment changes to %s',
  async (role) => {
    const session = await sessionFor(role);
    const [driver, vehicle] = await Promise.all([
      createDriver(prisma),
      createCompanyVehicle(prisma),
    ]);
    await assign(session, driver, vehicle).expect(403);
    await http()
      .post(`${assignments}/${randomUUID()}/end`)
      .set(session)
      .send({})
      .expect(403);
  },
);

it('lets office roles read the history and keeps Drivers out', async () => {
  await http()
    .get(assignments)
    .set(await sessionFor('MAINTENANCE_OFFICER'))
    .expect(200);
  await http()
    .get(assignments)
    .set(await sessionFor('DRIVER'))
    .expect(403);
});
