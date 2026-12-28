import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { CLOCK } from '#src/common/clock.js';
import { configureApp } from '#src/configure-app.js';
import type {
  Driver,
  LookupValue,
  User,
  UserRole,
  Vehicle,
} from '#src/generated/prisma/client.js';
import { purgeExpiredIdempotencyKeys } from '#src/idempotency/idempotency.interceptor.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import { createChecklist } from './factories/checklist.factory.js';
import { createDriver } from './factories/driver.factory.js';
import { createFile } from './factories/file.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const api = '/api/v1';
const checklists = api + '/checklists';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
let app: NestExpressApplication;
let passwordHash: string;
let photo: Buffer;
let site: LookupValue;
let admin: User;
// Set by a test to move the server's clock; null means the real time.
let clockNow: Date | null = null;

type Session = { Cookie: string; 'X-CSRF-Token': string };
interface DriverLogin {
  session: Session;
  driver: Driver;
  user: User;
}
interface ChecklistBody {
  id: string;
  driver: { id: string };
  [field: string]: unknown;
}
interface VehicleChoiceBody {
  id: string;
  lastOdometerOut: string | null;
}
interface ContextBody {
  assignedVehicle: VehicleChoiceBody | null;
  availableVehicles: VehicleChoiceBody[];
  openChecklist: { id: string } | null;
}

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
  photo = await sharp({
    create: { width: 64, height: 48, channels: 3, background: '#cccccc' },
  })
    .png()
    .toBuffer();
  [site, admin] = await Promise.all([
    createLookupValue(prisma, { type: 'SITE_AREA' }),
    createUser(prisma, { role: 'ADMIN' }),
  ]);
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

/** A Driver login, optionally assigned to a vehicle before signing in. */
async function driverLogin(assignedVehicle?: Vehicle): Promise<DriverLogin> {
  const driver = await createDriver(prisma);
  if (assignedVehicle) await assign(driver, assignedVehicle);
  const user = await createUser(prisma, {
    role: 'DRIVER',
    passwordHash,
    driver: { connect: { id: driver.id } },
  });
  return { session: await signIn(user), driver, user };
}

function assign(driver: Driver, vehicle: Vehicle) {
  return prisma.assignment.create({
    data: {
      driverId: driver.id,
      vehicleId: vehicle.id,
      startedAt: new Date(),
      startedById: admin.id,
    },
  });
}

function manual(manualStatus: 'DISPOSED' | 'OUT_OF_SERVICE') {
  return {
    manualStatus,
    manualStatusReason: 'Test status',
    manualStatusSetAt: new Date(),
  };
}

async function uploadPhoto(session: Session): Promise<string> {
  const response = await http()
    .post(api + '/files')
    .set(session)
    .field('category', 'ODOMETER_PHOTO')
    .attach('file', photo, 'odometer.png')
    .expect(201);
  return (dataOf(response.body) as { id: string }).id;
}

async function checklistBody(
  session: Session,
  vehicle: Vehicle,
  overrides: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  return {
    vehicleId: vehicle.id,
    startedAt: new Date().toISOString(),
    originSiteId: site.id,
    destinationSiteId: site.id,
    odometerIn: '1200.5',
    odometerInPhotoId: await uploadPhoto(session),
    inspection: {
      brakes: 'GOOD',
      lights: 'GOOD',
      oil: 'GOOD',
      water: 'GOOD',
      battery: 'GOOD',
      air: 'GOOD',
      gas: 'GOOD',
      engine: 'GOOD',
      tires: 'GOOD',
      tools: 'GOOD',
      self: 'GOOD',
    },
    remarks: 'Ready to go',
    ...overrides,
  };
}

function file(session: Session, body: Record<string, unknown>) {
  return http().post(checklists).set(session).send(body);
}

async function contextFor(session: Session): Promise<ContextBody> {
  const response = await http()
    .get(checklists + '/new-context')
    .set(session)
    .expect(200);
  return dataOf(response.body) as ContextBody;
}

it('requires a session and the right role', async () => {
  await http().get(checklists).expect(401);
  await http()
    .get(checklists + '/new-context')
    .expect(401);
  const fleet = await sessionFor('FLEET_OFFICER');
  await http().get(checklists).set(fleet).expect(200);
  await http()
    .get(checklists + '/new-context')
    .set(fleet)
    .expect(403);
  await http()
    .post(checklists)
    .set(await sessionFor('VIEWER'))
    .send({})
    .expect(403);
});

it('fills in the assigned vehicle and refuses any other for that driver (TC-27.1)', async () => {
  const [assigned, other] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const { session, driver } = await driverLogin(assigned);
  const context = await contextFor(session);
  expect(context).toMatchObject({
    assignedVehicle: { id: assigned.id, lastOdometerOut: null },
    availableVehicles: [],
    openChecklist: null,
  });
  const refused = await file(
    session,
    await checklistBody(session, other),
  ).expect(422);
  expect(errorOf(refused.body).code).toBe('VEHICLE_NOT_ALLOWED_FOR_DRIVER');
  const someoneElse = await createDriver(prisma);
  const created = await file(
    session,
    await checklistBody(session, assigned, { driverId: someoneElse.id }),
  ).expect(201);
  expect(dataOf(created.body)).toMatchObject({
    vehicle: { id: assigned.id, plateNumber: assigned.plateNumber },
    driver: { id: driver.id },
    status: 'OPEN',
  });
});

it('offers eligible Company vehicles to a driver without an assignment (TC-27.1a)', async () => {
  const [
    eligible,
    disposed,
    outOfService,
    underRepair,
    underMaintenance,
    assignedElsewhere,
  ] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma, manual('DISPOSED')),
    createCompanyVehicle(prisma, manual('OUT_OF_SERVICE')),
    createCompanyVehicle(prisma, { derivedStatus: 'UNDER_REPAIR' }),
    createCompanyVehicle(prisma, { derivedStatus: 'UNDER_MAINTENANCE' }),
    createCompanyVehicle(prisma, { derivedStatus: 'ASSIGNED' }),
  ]);
  const { session } = await driverLogin();
  const { assignedVehicle, availableVehicles } = await contextFor(session);
  const offered = availableVehicles.map(({ id }) => id);
  expect(assignedVehicle).toBeNull();
  expect(offered).toEqual(
    expect.arrayContaining([
      eligible.id,
      assignedElsewhere.id,
      underRepair.id,
      underMaintenance.id,
    ]),
  );
  expect(offered).not.toContain(disposed.id);
  expect(offered).not.toContain(outOfService.id);
  for (const vehicle of [disposed, outOfService]) {
    const refused = await file(
      session,
      await checklistBody(session, vehicle),
    ).expect(422);
    expect(errorOf(refused.body).code).toBe('VEHICLE_NOT_ALLOWED_FOR_DRIVER');
  }
});

it.each(['UNDER_REPAIR', 'UNDER_MAINTENANCE'] as const)(
  'lets an unassigned driver file for a vehicle marked %s (TC-27.1a)',
  async (derivedStatus) => {
    const vehicle = await createCompanyVehicle(prisma, { derivedStatus });
    const { session } = await driverLogin();
    const created = await file(
      session,
      await checklistBody(session, vehicle),
    ).expect(201);
    expect(dataOf(created.body)).toMatchObject({ vehicle: { id: vehicle.id } });
  },
);

it('saves a checklist as Open with inspection, tools, and the issue flag (TC-27.2)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session, user } = await driverLogin(vehicle);
  const body = await checklistBody(session, vehicle, {
    tools: [
      { name: 'Tire wrench', quantity: 1, condition: 'GOOD', notes: null },
      { name: 'Jack', quantity: 2, condition: 'BAD' },
    ],
    comments: 'Left mirror loose',
  });
  (body.inspection as Record<string, string>).tires = 'FOR_REPAIR';
  const response = await file(session, body).expect(201);
  expect(dataOf(response.body)).toMatchObject({
    status: 'OPEN',
    isOverdue: false,
    odometerIn: '1200.5',
    odometerInPhoto: {
      id: body.odometerInPhotoId,
      category: 'ODOMETER_PHOTO',
    },
    odometerOut: null,
    odometerOutPhoto: null,
    distance: null,
    completedAt: null,
    origin: { id: site.id, name: site.name },
    destination: { id: site.id },
    inspection: { tires: 'FOR_REPAIR', brakes: 'GOOD' },
    hasIssues: true,
    tools: [
      { lineNo: 1, name: 'Tire wrench', quantity: 1, condition: 'GOOD' },
      { lineNo: 2, name: 'Jack', quantity: 2, condition: 'BAD', notes: null },
    ],
    remarks: 'Ready to go',
    comments: 'Left mirror loose',
    createdBy: { id: user.id },
    jobOrderIds: [],
    allowedActions: ['update'],
  });
});

it.each([
  ['a missing inspection item', { inspection: { brakes: 'GOOD' } }],
  ['empty remarks', { remarks: ' ' }],
  [
    'more than 20 tools',
    {
      tools: Array.from({ length: 21 }, () => ({
        name: 'Rag',
        quantity: 1,
        condition: 'GOOD',
      })),
    },
  ],
  ['a negative odometer', { odometerIn: '-1' }],
])('rejects %s (TC-27.2)', async (_case, overrides) => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin(vehicle);
  const response = await file(
    session,
    await checklistBody(session, vehicle, overrides),
  ).expect(400);
  expect(errorOf(response.body).code).toBe('VALIDATION_FAILED');
});

it('refuses a photo of another category or one already used (TC-27.2)', async () => {
  const [first, second] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const { session, user } = await driverLogin();
  const license = await createFile(prisma, user.id);
  const wrong = await file(
    session,
    await checklistBody(session, first, { odometerInPhotoId: license.id }),
  ).expect(422);
  expect(errorOf(wrong.body).code).toBe('FILE_CATEGORY_MISMATCH');
  const body = await checklistBody(session, first);
  const saved = await file(session, body).expect(201);
  await complete(session, (dataOf(saved.body) as ChecklistBody).id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(session),
  }).expect(200);
  const reused = await file(
    session,
    await checklistBody(session, second, {
      odometerInPhotoId: body.odometerInPhotoId,
    }),
  ).expect(422);
  expect(errorOf(reused.body).code).toBe('FILE_CATEGORY_MISMATCH');
});

it.each(['removed by orphan cleanup', 'attached to a saved trip'] as const)(
  'leaves a replay refused when its original upload was %s',
  async (state) => {
    const [first, second] = await Promise.all([
      createCompanyVehicle(prisma),
      createCompanyVehicle(prisma),
    ]);
    const { session } = await driverLogin();
    const original = await checklistBody(session, first);
    const uploadId = String(original.odometerInPhotoId);
    let savedId: string | undefined;
    if (state === 'removed by orphan cleanup') {
      await prisma.file.delete({ where: { id: uploadId } });
    } else {
      const saved = await file(session, original).expect(201);
      savedId = (dataOf(saved.body) as ChecklistBody).id;
      await complete(session, savedId, {
        odometerOut: '1250.0',
        odometerOutPhotoId: await uploadPhoto(session),
      }).expect(200);
    }
    const key = randomUUID();
    const replay = {
      ...original,
      vehicleId: second.id,
      capturedAt: new Date().toISOString(),
    };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const refused = await file(session, replay)
        .set('Idempotency-Key', key)
        .expect(422);
      expect(errorOf(refused.body).code).toBe('FILE_CATEGORY_MISMATCH');
    }
    expect(
      await prisma.checklist.count({ where: { vehicleId: second.id } }),
    ).toBe(0);
    if (savedId)
      await expect(
        prisma.checklist.findUniqueOrThrow({ where: { id: savedId } }),
      ).resolves.toMatchObject({ odometerInPhotoId: uploadId });
    else
      await expect(
        prisma.file.findUnique({ where: { id: uploadId } }),
      ).resolves.toBeNull();
  },
);

it('refuses a second checklist while one is Open and points to it (TC-27.3)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin(vehicle);
  const created = await file(
    session,
    await checklistBody(session, vehicle),
  ).expect(201);
  const { id } = dataOf(created.body) as ChecklistBody;
  const refused = await file(
    session,
    await checklistBody(session, vehicle),
  ).expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'CHECKLIST_OPEN_EXISTS',
    details: [{ field: 'openChecklistId', message: id }],
  });
  expect((await contextFor(session)).openChecklist).toMatchObject({
    id,
    vehicle: { id: vehicle.id },
  });
});

it('refuses a driver without pointing to another driver’s open checklist (TC-27.3)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const first = await driverLogin(vehicle);
  await file(first.session, await checklistBody(first.session, vehicle)).expect(
    201,
  );
  // Reassigned while the first driver's trip is still Open.
  await prisma.assignment.updateMany({
    where: { driverId: first.driver.id, endedAt: null },
    data: { endedAt: new Date(), endedById: admin.id },
  });
  const second = await driverLogin(vehicle);

  const refused = await file(
    second.session,
    await checklistBody(second.session, vehicle),
  ).expect(422);

  const error = errorOf(refused.body) as { details?: unknown[] };
  expect(error).toMatchObject({
    code: 'CHECKLIST_OPEN_EXISTS',
    message:
      "Another driver's trip on this vehicle is still open. Ask the motorpool to complete it.",
  });
  expect(error.details ?? []).toEqual([]);
});

it('refuses an odometer in below the last odometer out and shows it (TC-27.4)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session, driver, user } = await driverLogin(vehicle);
  const outPhoto = await createFile(prisma, user.id, {
    category: 'ODOMETER_PHOTO',
  });
  await createChecklist(
    prisma,
    { driverId: driver.id, createdById: user.id },
    {
      vehicleId: vehicle.id,
      status: 'COMPLETED',
      odometerIn: '1400.0',
      odometerOut: '1500.0',
      odometerOutPhotoId: outPhoto.id,
      distance: '100.0',
      completedAt: new Date(),
    },
  );
  expect((await contextFor(session)).assignedVehicle).toMatchObject({
    lastOdometerOut: '1500.0',
  });
  const refused = await file(
    session,
    await checklistBody(session, vehicle, { odometerIn: '1499.9' }),
  ).expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'ODOMETER_BELOW_PREVIOUS',
    message: expect.stringContaining('1,500.0 km') as unknown,
  });
  await file(
    session,
    await checklistBody(session, vehicle, { odometerIn: '1500.0' }),
  ).expect(201);
  expect(
    (await app.get(VehiclesService).getLatestOdometer(vehicle.id))?.toFixed(1),
  ).toBe('1500.0');
});

it('shows Drivers only their own checklists and photos (TC-30.2)', async () => {
  const [mine, theirs] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const me = await driverLogin(mine);
  const other = await driverLogin(theirs);
  const own = dataOf(
    (await file(me.session, await checklistBody(me.session, mine)).expect(201))
      .body,
  ) as ChecklistBody & { odometerInPhoto: { id: string } };
  const foreign = dataOf(
    (
      await file(
        other.session,
        await checklistBody(other.session, theirs),
      ).expect(201)
    ).body,
  ) as ChecklistBody & { odometerInPhoto: { id: string } };

  const list = await http().get(checklists).set(me.session).expect(200);
  expect((dataOf(list.body) as ChecklistBody[]).map(({ id }) => id)).toEqual([
    own.id,
  ]);
  await http().get(`${checklists}/${foreign.id}`).set(me.session).expect(404);
  await http()
    .get(`${api}/files/${foreign.odometerInPhoto.id}`)
    .set(me.session)
    .expect(404);
  await http()
    .get(`${api}/files/${own.odometerInPhoto.id}`)
    .set(me.session)
    .expect(200);

  const officer = await sessionFor('FLEET_OFFICER');
  await http().get(`${checklists}/${foreign.id}`).set(officer).expect(200);
  await http()
    .get(`${api}/files/${foreign.odometerInPhoto.id}`)
    .set(officer)
    .expect(200);
  const filtered = await http()
    .get(checklists)
    .set(officer)
    .query({ vehicleId: theirs.id, status: 'OPEN' })
    .expect(200);
  expect(
    (dataOf(filtered.body) as ChecklistBody[]).map(({ id }) => id),
  ).toEqual([foreign.id]);
});

it('lets office staff file for a driver, who must be named (TC-27.2)', async () => {
  const vehicle = await createCompanyVehicle(prisma, {
    derivedStatus: 'UNDER_MAINTENANCE',
  });
  const driver = await createDriver(prisma);
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  const missing = await file(
    officer,
    await checklistBody(officer, vehicle),
  ).expect(400);
  expect(errorOf(missing.body)).toMatchObject({
    code: 'VALIDATION_FAILED',
    details: [{ field: 'driverId' }],
  });
  const created = await file(
    officer,
    await checklistBody(officer, vehicle, { driverId: driver.id }),
  ).expect(201);
  expect(dataOf(created.body)).toMatchObject({ driver: { id: driver.id } });
  const { availableVehicles, openChecklist } = await contextFor(officer);
  expect(openChecklist).toBeNull();
  expect(availableVehicles).toContainEqual(
    expect.objectContaining({ id: vehicle.id }),
  );
});

it('lets only one of two simultaneous creates open a checklist (TC-BR-27)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  const [first, second] = await Promise.all([
    createDriver(prisma),
    createDriver(prisma),
  ]);
  const bodies = await Promise.all([
    checklistBody(officer, vehicle, { driverId: first.id }),
    checklistBody(officer, vehicle, { driverId: second.id }),
  ]);
  const responses = await Promise.all(
    bodies.map((body) => file(officer, body)),
  );
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 422]);
  const refused = responses.find(({ status }) => status === 422);
  expect(errorOf(refused?.body).code).toBe('CHECKLIST_OPEN_EXISTS');
});

it('limits a driver to one open trip, including trips the motorpool files (TC-27.5)', async () => {
  const [first, second] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
  ]);
  const { session, driver } = await driverLogin();
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  const created = await file(
    officer,
    await checklistBody(officer, first, { driverId: driver.id }),
  ).expect(201);
  const { id } = dataOf(created.body) as ChecklistBody;

  const byDriver = await file(
    session,
    await checklistBody(session, second),
  ).expect(422);
  const byOfficer = await file(
    officer,
    await checklistBody(officer, second, { driverId: driver.id }),
  ).expect(422);
  for (const refused of [byDriver, byOfficer])
    expect(errorOf(refused.body)).toMatchObject({
      code: 'CHECKLIST_OPEN_EXISTS',
      message: `This driver already has an open trip on ${first.plateNumber}. End it first.`,
      details: [{ field: 'openChecklistId', message: id }],
    });

  await complete(officer, id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(officer),
  }).expect(200);
  await file(session, await checklistBody(session, second)).expect(201);
});

it('lets only one of two simultaneous creates for a driver open a trip (TC-BR-45)', async () => {
  const [first, second, driver, officer] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
    createDriver(prisma),
    sessionFor('MAINTENANCE_OFFICER'),
  ]);
  const bodies = await Promise.all(
    [first, second].map((vehicle) =>
      checklistBody(officer, vehicle, { driverId: driver.id }),
    ),
  );
  const responses = await Promise.all(
    bodies.map((body) => file(officer, body)),
  );
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 422]);
  const refused = responses.find(({ status }) => status === 422);
  expect(errorOf(refused?.body).code).toBe('CHECKLIST_OPEN_EXISTS');
});

it('replays a repeated Idempotency-Key and saves one checklist (TC-IDEM-01)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin(vehicle);
  const key = randomUUID();
  const body = await checklistBody(session, vehicle);
  const first = await file(session, body)
    .set('Idempotency-Key', key)
    .expect(201);
  const again = await file(session, body)
    .set('Idempotency-Key', key)
    .expect(201);
  expect(again.body).toEqual(first.body);
  await expect(
    prisma.checklist.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);
});

const ALL_GOOD = {
  brakes: 'GOOD',
  lights: 'GOOD',
  oil: 'GOOD',
  water: 'GOOD',
  battery: 'GOOD',
  air: 'GOOD',
  gas: 'GOOD',
  engine: 'GOOD',
  tires: 'GOOD',
  tools: 'GOOD',
  self: 'GOOD',
};

/** A Driver with an Open checklist on their assigned vehicle (odometer in 1200.5). */
async function openTrip() {
  const vehicle = await createCompanyVehicle(prisma);
  const login = await driverLogin(vehicle);
  const created = await file(
    login.session,
    await checklistBody(login.session, vehicle),
  ).expect(201);
  return {
    ...login,
    vehicle,
    checklist: dataOf(created.body) as ChecklistBody,
  };
}

function complete(
  session: Session,
  checklistId: string,
  body: Record<string, unknown>,
) {
  return http()
    .post(`${checklists}/${checklistId}/complete`)
    .set(session)
    .send(body);
}

function edit(
  session: Session,
  checklistId: string,
  body: Record<string, unknown>,
) {
  return http().patch(`${checklists}/${checklistId}`).set(session).send(body);
}

it('completes a trip with the odometer out, photo, and distance (TC-28.1)', async () => {
  const { session, vehicle, checklist } = await openTrip();
  const photoId = await uploadPhoto(session);
  const response = await complete(session, checklist.id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: photoId,
  }).expect(200);
  expect(dataOf(response.body)).toMatchObject({
    status: 'COMPLETED',
    odometerOut: '1250.0',
    odometerOutPhoto: { id: photoId, category: 'ODOMETER_PHOTO' },
    distance: '49.5',
    completedAt: expect.any(String) as unknown,
    isOverdue: false,
    allowedActions: [],
  });
  expect(
    (await app.get(VehiclesService).getLatestOdometer(vehicle.id))?.toFixed(1),
  ).toBe('1250.0');
  const again = await complete(session, checklist.id, {
    odometerOut: '1260.0',
    odometerOutPhotoId: await uploadPhoto(session),
  }).expect(422);
  expect(errorOf(again.body).code).toBe('CHECKLIST_COMPLETED');
});

it('refuses an odometer out below the odometer in (TC-28.2)', async () => {
  const { session, checklist } = await openTrip();
  const response = await complete(session, checklist.id, {
    odometerOut: '1200.4',
    odometerOutPhotoId: await uploadPhoto(session),
  }).expect(422);
  expect(errorOf(response.body).code).toBe('ODOMETER_OUT_BELOW_IN');
});

it('asks to confirm a trip over 1,000 km and accepts only that code (TC-28.3, TC-CONF-01)', async () => {
  const { session, checklist } = await openTrip();
  const body = {
    odometerOut: '2200.6',
    odometerOutPhotoId: await uploadPhoto(session),
  };
  const first = await complete(session, checklist.id, body).expect(422);
  expect(errorOf(first.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [{ field: 'odometerOut', code: 'TRIP_DISTANCE_HIGH' }],
  });
  await complete(session, checklist.id, {
    ...body,
    confirmWarnings: ['ODOMETER_JUMP'],
  }).expect(422);
  const confirmed = await complete(session, checklist.id, {
    ...body,
    confirmWarnings: ['TRIP_DISTANCE_HIGH'],
  }).expect(200);
  expect(dataOf(confirmed.body)).toMatchObject({ distance: '1000.1' });
});

it('refuses to end a trip over 10,000 km, even confirmed (TC-28.4)', async () => {
  const { session, checklist } = await openTrip();
  const odometerOutPhotoId = await uploadPhoto(session);
  const confirmWarnings = ['TRIP_DISTANCE_HIGH'];
  const tooLong = { odometerOut: '11200.6', odometerOutPhotoId };
  for (const body of [tooLong, { ...tooLong, confirmWarnings }]) {
    const refused = await complete(session, checklist.id, body).expect(422);
    expect(errorOf(refused.body)).toMatchObject({
      code: 'TRIP_DISTANCE_TOO_HIGH',
      details: [{ field: 'odometerOut' }],
    });
  }
  const longest = { odometerOut: '11200.5', odometerOutPhotoId };
  const asked = await complete(session, checklist.id, longest).expect(422);
  expect(errorOf(asked.body).code).toBe('CONFIRMATION_REQUIRED');
  const ended = await complete(session, checklist.id, {
    ...longest,
    confirmWarnings,
  }).expect(200);
  expect(dataOf(ended.body)).toMatchObject({ distance: '10000.0' });
});

it('refuses a correction over 10,000 km, and lets a saved one be fixed (TC-28.4, TC-30.1)', async () => {
  const { session, checklist } = await openTrip();
  await complete(session, checklist.id, {
    odometerOut: '11200.0',
    odometerOutPhotoId: await uploadPhoto(session),
    confirmWarnings: ['TRIP_DISTANCE_HIGH'],
  }).expect(200);
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  for (const reading of [
    { odometerOut: '11200.6' },
    { odometerIn: '1199.9' },
  ]) {
    const refused = await edit(officer, checklist.id, {
      ...reading,
      confirmWarnings: ['TRIP_DISTANCE_HIGH'],
    }).expect(422);
    expect(errorOf(refused.body).code).toBe('TRIP_DISTANCE_TOO_HIGH');
  }
  // A trip saved before the limit existed.
  await prisma.checklist.update({
    where: { id: checklist.id },
    data: { odometerOut: '270000000.0', distance: '269998799.5' },
  });
  await edit(officer, checklist.id, { remarks: 'Checked' }).expect(200);
  const fixed = await edit(officer, checklist.id, {
    odometerOut: '1250.0',
  }).expect(200);
  expect(dataOf(fixed.body)).toMatchObject({ distance: '49.5' });
});

it('lets a Driver edit only their own Open checklist (TC-30.3)', async () => {
  const { session, checklist } = await openTrip();
  const other = await openTrip();
  const edited = await edit(session, checklist.id, {
    remarks: 'Spare tire added',
  }).expect(200);
  expect(dataOf(edited.body)).toMatchObject({
    remarks: 'Spare tire added',
    allowedActions: ['update'],
  });
  await edit(session, other.checklist.id, { remarks: 'Not mine' }).expect(404);
  const outside = await edit(session, checklist.id, {
    odometerOut: '1300.0',
    odometerOutPhotoId: await uploadPhoto(session),
  }).expect(400);
  expect(errorOf(outside.body).code).toBe('VALIDATION_FAILED');
  await complete(session, checklist.id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(session),
  }).expect(200);
  await edit(session, checklist.id, { remarks: 'Too late' }).expect(403);
});

it('lets an officer correct a checklist; a changed reading keeps its photo unless replaced (TC-30.1)', async () => {
  const { session, checklist } = await openTrip();
  const outPhoto = await uploadPhoto(session);
  await complete(session, checklist.id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: outPhoto,
  }).expect(200);
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  const noPhoto = await edit(officer, checklist.id, {
    odometerOut: '1255.0',
  }).expect(200);
  expect(dataOf(noPhoto.body)).toMatchObject({
    odometerOut: '1255.0',
    odometerOutPhoto: { id: outPhoto },
  });
  const newPhoto = await uploadPhoto(officer);
  const corrected = await edit(officer, checklist.id, {
    odometerOut: '1260.0',
    odometerOutPhotoId: newPhoto,
    inspection: { ...ALL_GOOD, oil: 'BAD' },
    tools: [{ name: 'Flashlight', quantity: 1, condition: 'GOOD' }],
  }).expect(200);
  expect(dataOf(corrected.body)).toMatchObject({
    status: 'COMPLETED',
    odometerOut: '1260.0',
    odometerOutPhoto: { id: newPhoto },
    distance: '59.5',
    hasIssues: true,
    inspection: { oil: 'BAD' },
    tools: [{ lineNo: 1, name: 'Flashlight' }],
  });
  const entries = await prisma.auditLog.findMany({
    where: { entityId: checklist.id, action: 'checklist.updated' },
    orderBy: { createdAt: 'asc' },
    select: { changes: true },
  });
  expect(entries.map((entry) => entry.changes)).toMatchObject([
    { odometerOut: { from: '1250.0', to: '1255.0' } },
    { odometerOut: { from: '1255.0', to: '1260.0' } },
  ]);
  const below = await edit(officer, checklist.id, {
    odometerOut: '1100.0',
    odometerOutPhotoId: await uploadPhoto(officer),
  }).expect(422);
  expect(errorOf(below.body).code).toBe('ODOMETER_OUT_BELOW_IN');
});

it('refuses an odometer in correction below an earlier trip (TC-30.1)', async () => {
  const { session, driver, user, vehicle, checklist } = await openTrip();
  const [earlierIn, earlierOut] = await Promise.all([
    createFile(prisma, user.id, { category: 'ODOMETER_PHOTO' }),
    createFile(prisma, user.id, { category: 'ODOMETER_PHOTO' }),
  ]);
  await createChecklist(
    prisma,
    { driverId: driver.id, createdById: user.id },
    {
      vehicleId: vehicle.id,
      startedAt: new Date(Date.now() - 3 * 86_400_000),
      status: 'COMPLETED',
      odometerIn: '1000.0',
      odometerInPhotoId: earlierIn.id,
      odometerOut: '1100.0',
      odometerOutPhotoId: earlierOut.id,
      distance: '100.0',
      completedAt: new Date(Date.now() - 2 * 86_400_000),
    },
  );
  const refused = await edit(session, checklist.id, {
    odometerIn: '1099.0',
    odometerInPhotoId: await uploadPhoto(session),
  }).expect(422);
  expect(errorOf(refused.body).code).toBe('ODOMETER_BELOW_PREVIOUS');
  const refusedWithoutPhoto = await edit(session, checklist.id, {
    odometerIn: '1099.0',
  }).expect(422);
  expect(errorOf(refusedWithoutPhoto.body).code).toBe(
    'ODOMETER_BELOW_PREVIOUS',
  );
  const { odometerInPhoto } = checklist as ChecklistBody & {
    odometerInPhoto: { id: string };
  };
  const kept = await edit(session, checklist.id, {
    odometerIn: '1150.0',
  }).expect(200);
  expect(dataOf(kept.body)).toMatchObject({
    odometerIn: '1150.0',
    odometerInPhoto: { id: odometerInPhoto.id },
  });
  await expect(
    prisma.auditLog.findFirst({
      where: { entityId: checklist.id, action: 'checklist.updated' },
      select: { changes: true },
    }),
  ).resolves.toMatchObject({
    changes: { odometerIn: { from: '1200.5', to: '1150.0' } },
  });
  const newPhoto = await uploadPhoto(session);
  const replaced = await edit(session, checklist.id, {
    odometerIn: '1160.0',
    odometerInPhotoId: newPhoto,
  }).expect(200);
  expect(dataOf(replaced.body)).toMatchObject({
    odometerIn: '1160.0',
    odometerInPhoto: { id: newPhoto },
  });
});

async function historicalTrips() {
  const [session, driver, vehicle] = await Promise.all([
    sessionFor('MAINTENANCE_OFFICER'),
    createDriver(prisma),
    createCompanyVehicle(prisma),
  ]);
  async function add(day: number, reading: number) {
    const outPhoto = await createFile(prisma, admin.id, {
      category: 'ODOMETER_PHOTO',
    });
    return createChecklist(
      prisma,
      { driverId: driver.id, createdById: admin.id },
      {
        vehicleId: vehicle.id,
        startedAt: new Date(Date.UTC(2026, 10, day)),
        completedAt: new Date('2026-11-18T00:00:00Z'),
        status: 'COMPLETED',
        odometerIn: reading,
        odometerOut: reading + 50,
        odometerOutPhotoId: outPhoto.id,
        distance: 50,
      },
    );
  }
  return { session, add };
}

it('rejects a moved trip that invalidates a later reading while allowing exact start ties', async () => {
  const { session, add } = await historicalTrips();
  const [earlier, moved] = await Promise.all([add(10, 1000), add(15, 1200)]);
  const rejected = await edit(session, moved.id, {
    startedAt: '2026-11-09T00:00:00.000Z',
  }).expect(400);
  expect(errorOf(rejected.body).details).toMatchObject([
    { field: 'startedAt' },
  ]);
  expect(
    await prisma.checklist.findUnique({ where: { id: earlier.id } }),
  ).toEqual(earlier);
  expect(
    await prisma.checklist.findUnique({ where: { id: moved.id } }),
  ).toEqual(moved);

  const later = await add(12, 1100);
  const stillRejected = await edit(session, moved.id, {
    startedAt: earlier.startedAt.toISOString(),
  }).expect(400);
  expect(errorOf(stillRejected.body).details).toMatchObject([
    { field: 'startedAt' },
  ]);
  await edit(session, moved.id, {
    startedAt: later.startedAt.toISOString(),
  }).expect(200);
  expect(
    await prisma.checklist.findUnique({ where: { id: moved.id } }),
  ).toMatchObject({
    startedAt: later.startedAt,
    odometerInPhotoId: moved.odometerInPhotoId,
    odometerOutPhotoId: moved.odometerOutPhotoId,
  });
});

it('refuses a correction above a later trip’s reading, and lets a wrong one be lowered (TC-30.4)', async () => {
  const { session, add } = await historicalTrips();
  const [earlier, later] = await Promise.all([add(10, 1000), add(15, 1200)]);
  const refused = await edit(session, earlier.id, {
    odometerOut: '1200.1',
  }).expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'ODOMETER_ABOVE_NEXT',
    message: expect.stringContaining('1,200.0 km') as string,
    details: [{ field: 'odometerOut' }],
  });
  await edit(session, earlier.id, { odometerOut: '1200' }).expect(200);
  // The latest trip has nothing after it.
  await edit(session, later.id, { odometerOut: '1300' }).expect(200);

  await prisma.checklist.update({
    where: { id: earlier.id },
    data: { odometerOut: 1901, distance: 901 },
  });
  await edit(session, earlier.id, { remarks: 'Unrelated edit.' }).expect(200);
  await edit(session, earlier.id, { odometerOut: '1300' }).expect(200);
});

it('serializes start-only edits whose combined order would reverse the readings', async () => {
  const { session, add } = await historicalTrips();
  const [earlier, later] = await Promise.all([add(10, 1000), add(15, 1200)]);
  const results = await Promise.all([
    edit(session, earlier.id, { startedAt: '2026-11-13T00:00:00.000Z' }),
    edit(session, later.id, { startedAt: '2026-11-12T00:00:00.000Z' }),
  ]);
  expect(results.filter(({ status }) => status === 200)).toHaveLength(1);
  const refused = results.find(
    ({ status }) => status === 400 || status === 422,
  );
  expect(refused).toBeDefined();
  expect(errorOf(refused?.body).details).toMatchObject([
    { field: 'startedAt' },
  ]);
  const [savedEarlier, savedLater] = await Promise.all([
    prisma.checklist.findUniqueOrThrow({ where: { id: earlier.id } }),
    prisma.checklist.findUniqueOrThrow({ where: { id: later.id } }),
  ]);
  expect(savedEarlier.startedAt.getTime()).toBeLessThan(
    savedLater.startedAt.getTime(),
  );
});

it('filters flagged and overdue checklists (TC-29.1)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const driver = await createDriver(prisma);
  const outPhoto = await createFile(prisma, admin.id, {
    category: 'ODOMETER_PHOTO',
  });
  const flagged = await createChecklist(
    prisma,
    { driverId: driver.id, createdById: admin.id },
    {
      vehicleId: vehicle.id,
      status: 'COMPLETED',
      hasIssues: true,
      brakes: 'FOR_REPAIR',
      odometerOut: '1010.0',
      odometerOutPhotoId: outPhoto.id,
      distance: '10.0',
      completedAt: new Date(),
    },
  );
  const overdue = await createChecklist(
    prisma,
    { driverId: driver.id, createdById: admin.id },
    {
      vehicleId: vehicle.id,
      startedAt: new Date(Date.now() - 25 * 3_600_000),
    },
  );
  const officer = await sessionFor('FLEET_OFFICER');
  const ids = async (query: Record<string, string>) => {
    const response = await http()
      .get(checklists)
      .set(officer)
      .query({ vehicleId: vehicle.id, ...query })
      .expect(200);
    return (dataOf(response.body) as ChecklistBody[]).map(({ id }) => id);
  };
  expect(await ids({ hasIssues: 'true' })).toEqual([flagged.id]);
  expect(await ids({ hasIssues: 'false' })).toEqual([overdue.id]);
  expect(await ids({ overdue: 'true' })).toEqual([overdue.id]);
  expect(await ids({ overdue: 'false' })).toEqual([flagged.id]);
  const detail = await http()
    .get(`${checklists}/${overdue.id}`)
    .set(officer)
    .expect(200);
  expect(dataOf(detail.body)).toMatchObject({ isOverdue: true });
});

it('asks to confirm a correction that makes the trip over 1,000 km (TC-CONF-01)', async () => {
  const { session, checklist } = await openTrip();
  await complete(session, checklist.id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(session),
  }).expect(200);
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  const body = {
    odometerOut: '2300.0',
    odometerOutPhotoId: await uploadPhoto(officer),
  };
  const first = await edit(officer, checklist.id, body).expect(422);
  expect(errorOf(first.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [{ code: 'TRIP_DISTANCE_HIGH' }],
  });
  await edit(officer, checklist.id, {
    ...body,
    confirmWarnings: ['TRIP_DISTANCE_HIGH'],
  }).expect(200);
  // No reading changes, so the long trip isn't asked about again.
  await edit(officer, checklist.id, { remarks: 'Checked' }).expect(200);
});

it('refuses a Personal vehicle (TC-BR-07a)', async () => {
  const department = await createLookupValue(prisma, { type: 'DEPARTMENT' });
  const plateNumber = 'PV ' + randomUUID().slice(0, 6).toUpperCase();
  const personal = await prisma.vehicle.create({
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
  const officer = await sessionFor('MAINTENANCE_OFFICER');
  const driver = await createDriver(prisma);
  const response = await file(
    officer,
    await checklistBody(officer, personal, { driverId: driver.id }),
  ).expect(422);
  expect(errorOf(response.body).code).toBe('VEHICLE_NOT_COMPANY');
});

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

it('validates a manual start and lets a driver end a fast-clock offline start when server time catches up', async () => {
  clockNow = new Date('2026-12-20T01:00:00.000Z');
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin(vehicle);
  const startedAt = '2026-12-20T01:04:00.000Z';
  const input = await checklistBody(session, vehicle, { startedAt });
  const future = await file(session, input).expect(400);
  expect(errorOf(future.body).details).toMatchObject([{ field: 'startedAt' }]);
  // TC-BR-43: midnight on 1 January 2000 in Manila is the earliest start.
  const tooEarly = await file(session, {
    ...input,
    startedAt: '1999-12-31T15:59:59.000Z',
  }).expect(400);
  expect(errorOf(tooEarly.body).details).toMatchObject([
    { field: 'startedAt' },
  ]);
  const created = await file(session, {
    ...input,
    capturedAt: startedAt,
  }).expect(201);
  const { id } = dataOf(created.body) as ChecklistBody;
  const end = {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(session),
  };
  const early = await complete(session, id, end).expect(422);
  expect(errorOf(early.body)).toMatchObject({ code: 'TRIP_START_IN_FUTURE' });
  clockNow = new Date(startedAt);
  const ended = await complete(session, id, end).expect(200);
  expect(dataOf(ended.body)).toMatchObject({
    startedAt,
    completedAt: startedAt,
  });
});

it('keeps both historical Manila occurrences but refuses them, and unsupported UTC years, as a new start', async () => {
  const { session, add } = await historicalTrips();
  const trip = await add(9, 1200);
  for (const startedAt of [
    '0000-12-31T15:00:00.000Z',
    '+010000-01-01T00:00:00.000Z',
  ]) {
    const rejected = await edit(session, trip.id, { startedAt }).expect(400);
    expect(errorOf(rejected.body).details).toMatchObject([
      { field: 'startedAt' },
    ]);
  }
  await expect(
    prisma.checklist.findUniqueOrThrow({ where: { id: trip.id } }),
  ).resolves.toMatchObject({
    startedAt: trip.startedAt,
    odometerInPhotoId: trip.odometerInPhotoId,
  });
  for (const startedAt of [
    '0001-01-01T00:00:00.000Z',
    '1944-01-01T00:00:00.000Z',
    '1977-09-21T14:00:00.000Z',
    '1977-09-21T15:00:00.000Z',
  ]) {
    const refused = await edit(session, trip.id, { startedAt }).expect(400);
    expect(errorOf(refused.body).details).toMatchObject([
      { field: 'startedAt' },
    ]);
    await prisma.checklist.update({
      where: { id: trip.id },
      data: { startedAt },
    });
    const reopened = await http()
      .get(`${checklists}/${trip.id}`)
      .set(session)
      .expect(200);
    expect(dataOf(reopened.body)).toMatchObject({ startedAt });
  }
});

it('keeps the capture time of an offline start and end trip (TC-42.3)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin(vehicle);
  const startedAt = ago(3 * DAY_MS);
  const created = await file(
    session,
    await checklistBody(session, vehicle, { capturedAt: startedAt }),
  ).expect(201);
  const checklist = dataOf(created.body) as ChecklistBody;
  // The Overdue rule counts from the capture time (BR-39).
  expect(checklist).toMatchObject({ startedAt, isOverdue: true });
  const completedAt = ago(2 * DAY_MS);
  const ended = await complete(session, checklist.id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(session),
    capturedAt: completedAt,
  }).expect(200);
  expect(dataOf(ended.body)).toMatchObject({
    status: 'COMPLETED',
    startedAt,
    completedAt,
  });
});

it('refuses a capture time in the future, over 7 days old, or before the start (TC-42.3)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin(vehicle);
  const future = await file(
    session,
    await checklistBody(session, vehicle, { capturedAt: ago(-10 * 60_000) }),
  ).expect(422);
  expect(errorOf(future.body)).toMatchObject({
    code: 'CAPTURED_AT_OUT_OF_RANGE',
    details: [{ field: 'capturedAt' }],
  });
  const tooOld = await file(
    session,
    await checklistBody(session, vehicle, { capturedAt: ago(8 * DAY_MS) }),
  ).expect(422);
  expect(errorOf(tooOld.body).code).toBe('CAPTURED_AT_OUT_OF_RANGE');
  // A phone a few minutes fast is within the grace.
  const created = await file(
    session,
    await checklistBody(session, vehicle, { capturedAt: ago(-3 * 60_000) }),
  ).expect(201);
  const checklist = dataOf(created.body) as ChecklistBody;
  const beforeStart = await complete(session, checklist.id, {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(session),
    capturedAt: ago(60_000),
  }).expect(422);
  expect(errorOf(beforeStart.body).code).toBe('CAPTURED_AT_OUT_OF_RANGE');
});

it('replays a start and an end trip resent after 25 hours, saving each once (TC-42.5)', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const { session } = await driverLogin(vehicle);
  const startKey = randomUUID();
  const body = await checklistBody(session, vehicle);
  const first = await file(session, body)
    .set('Idempotency-Key', startKey)
    .expect(201);
  const checklist = dataOf(first.body) as ChecklistBody;
  const endKey = randomUUID();
  const endBody = {
    odometerOut: '1250.0',
    odometerOutPhotoId: await uploadPhoto(session),
  };
  const ended = await complete(session, checklist.id, endBody)
    .set('Idempotency-Key', endKey)
    .expect(200);
  clockNow = new Date(Date.now() + 25 * HOUR_MS);
  await purgeExpiredIdempotencyKeys(prisma, clockNow);
  const startAgain = await file(session, body)
    .set('Idempotency-Key', startKey)
    .expect(201);
  const endAgain = await complete(session, checklist.id, endBody)
    .set('Idempotency-Key', endKey)
    .expect(200);
  expect(startAgain.body).toEqual(first.body);
  expect(endAgain.body).toEqual(ended.body);
  await expect(
    prisma.checklist.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);
});
