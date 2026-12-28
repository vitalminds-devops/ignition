import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { AuditService } from '#src/audit/audit.service.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { configureApp } from '#src/configure-app.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { UserRole } from '#src/generated/prisma/client.js';
import { createUser } from './factories/user.factory.js';
import { createChecklist } from './factories/checklist.factory.js';
import { createDriver } from './factories/driver.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createSession } from './factories/session.factory.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf } from './response-body.js';

let app: NestExpressApplication;
let prisma: PrismaClient;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaClient);
});

afterAll(async () => {
  await app.close();
});

async function dashboard(role: UserRole, canApproveJobOrders = false) {
  const { Cookie } = await createSession(app, role, canApproveJobOrders);
  return request(app.getHttpServer())
    .get('/api/v1/dashboard?from=2026-11-01&to=2026-11-30')
    .set('Cookie', Cookie);
}

it('TC-38.1–5 counts Company vehicles by effective status and exposes the requested period', async () => {
  await createCompanyVehicle(prisma, { derivedStatus: 'ASSIGNED' });
  await createCompanyVehicle(prisma, {
    derivedStatus: 'ASSIGNED',
    manualStatus: 'OUT_OF_SERVICE',
    manualStatusReason: 'Test maintenance',
    manualStatusSetAt: new Date(),
  });
  // Counted in the fleet, but left out of compliance like on its page (AC-38.2).
  await createCompanyVehicle(prisma, {
    manualStatus: 'DISPOSED',
    manualStatusReason: 'Test sale',
    manualStatusSetAt: new Date(),
  });
  const response = await dashboard('ADMIN');
  expect(response.status).toBe(200);
  expect(dataOf(response.body)).toMatchObject({
    from: '2026-11-01',
    to: '2026-11-30',
    fleet: {
      total: 3,
      byStatus: { AVAILABLE: 0, ASSIGNED: 1, OUT_OF_SERVICE: 1, DISPOSED: 1 },
    },
    compliance: {
      counts: { COMPLIANT: 0, EXPIRING_SOON: 0, EXPIRED: 0, MISSING: 2 },
      upcoming: [],
    },
    jobOrders: {
      awaitingApproval: 0,
      awaitingMyApproval: 0,
      inProgress: 0,
      onHold: 0,
    },
    checklists: { flagged: 0, overdue: 0 },
    fuel: {
      vehicles: { liters: '0.000', spend: { amount: '0.00', currency: 'PHP' } },
      topVehicles: [],
    },
    lowStockParts: [],
    recentActivity: [],
  });
});

it('TC-38.6 and access matrix preserve section permissions and the approver override', async () => {
  const fleet = await dashboard('FLEET_OFFICER');
  expect(fleet.status).toBe(200);
  expect(dataOf(fleet.body)).toMatchObject({
    jobOrders: null,
    lowStockParts: null,
  });
  const approver = await dashboard('FLEET_OFFICER', true);
  expect(dataOf(approver.body)).toMatchObject({
    jobOrders: { awaitingMyApproval: 0 },
  });
  const maintenance = await dashboard('MAINTENANCE_OFFICER');
  expect(dataOf(maintenance.body)).toMatchObject({
    fuel: null,
    lowStockParts: [],
  });
  const viewer = await dashboard('VIEWER');
  expect(dataOf(viewer.body)).toMatchObject({
    jobOrders: { awaitingMyApproval: 0 },
    fuel: { topVehicles: [] },
    recentActivity: [],
  });
  expect((await dashboard('DRIVER')).status).toBe(403);
  await request(app.getHttpServer()).get('/api/v1/dashboard').expect(401);
});

it('TC-38.4 groups fuel consumers and weights fleet efficiency using BR-15 readings', async () => {
  const a = await createCompanyVehicle(prisma);
  const b = await createCompanyVehicle(prisma);
  const [station, department, site, container] = await Promise.all([
    createLookupValue(prisma, { type: 'FUEL_STATION' }),
    createLookupValue(prisma, { type: 'DEPARTMENT' }),
    createLookupValue(prisma, { type: 'SITE_AREA' }),
    createLookupValue(prisma, { type: 'CONTAINER' }),
  ]);
  const common = {
    poNumber: 'TEST-PO',
    poAmount: '3000.00',
    fuelStationId: station.id,
    departmentId: department.id,
    siteAreaId: site.id,
  };
  await prisma.fuelEntry.createMany({
    data: [
      {
        ...common,
        purchaseDate: new Date('2026-10-31'),
        consumerType: 'VEHICLE',
        vehicleId: a.id,
        odometer: 100,
        liters: 10,
        actualAmount: 450,
      },
      {
        ...common,
        purchaseDate: new Date('2026-11-01'),
        consumerType: 'VEHICLE',
        vehicleId: a.id,
        odometer: 200,
        liters: 10,
        actualAmount: 500,
      },
      {
        ...common,
        purchaseDate: new Date('2026-11-02'),
        consumerType: 'VEHICLE',
        vehicleId: a.id,
        odometer: 300,
        liters: 20,
        actualAmount: 1000,
      },
      {
        ...common,
        purchaseDate: new Date('2026-11-02'),
        consumerType: 'VEHICLE',
        vehicleId: b.id,
        odometer: 150,
        liters: 10,
        actualAmount: 500,
      },
      {
        ...common,
        purchaseDate: new Date('2026-11-30'),
        consumerType: 'VEHICLE',
        vehicleId: b.id,
        odometer: 200,
        liters: 20,
        actualAmount: 800,
      },
      {
        ...common,
        purchaseDate: new Date('2026-11-30'),
        consumerType: 'CONTAINER',
        containerId: container.id,
        liters: 10,
        actualAmount: 350,
      },
      {
        ...common,
        purchaseDate: new Date('2026-12-01'),
        consumerType: 'VEHICLE',
        vehicleId: b.id,
        odometer: 270,
        liters: 10,
        actualAmount: 500,
      },
    ],
  });
  const result = await dashboard('ADMIN');
  expect(result.status).toBe(200);
  expect(dataOf(result.body)).toMatchObject({
    fuel: {
      vehicles: {
        liters: '60.000',
        spend: { amount: '2800.00', currency: 'PHP' },
      },
      containers: {
        liters: '10.000',
        spend: { amount: '350.00', currency: 'PHP' },
      },
      averagePricePerLiter: { amount: '45.00', currency: 'PHP' },
      fleetKmPerLiter: '5.00',
      topVehicles: [
        {
          vehicle: { id: a.id },
          liters: '30.000',
          spend: { amount: '1500.00' },
        },
        {
          vehicle: { id: b.id },
          liters: '30.000',
          spend: { amount: '1300.00' },
        },
      ],
    },
  });
  const { Cookie } = await createSession(app, 'ADMIN');
  const defaultRange = await request(app.getHttpServer())
    .get('/api/v1/dashboard')
    .set('Cookie', Cookie)
    .expect(200);
  expect(dataOf(defaultRange.body)).toMatchObject({
    from: manilaDate(new Date()).slice(0, 7) + '-01',
  });
  await request(app.getHttpServer())
    .get('/api/v1/dashboard')
    .set('Cookie', Cookie)
    .query({ from: '2026-11-30', to: '2026-11-01' })
    .expect(400);
});

it('TC-38.2–6 returns next expiries, current work, low stock, and readable activity', async () => {
  const { id: actorId, Cookie } = await createSession(app, 'ADMIN', true);
  const other = await createUser(prisma, { role: 'MAINTENANCE_OFFICER' });
  const vehicle = await createCompanyVehicle(prisma);
  const now = new Date();
  const day = (offset: number) =>
    new Date(manilaDate(new Date(now.getTime() + offset * 86_400_000)));
  const expiryOffset = (index: number) => index + (index < 2 ? 1 : 40);
  const drivers = await Promise.all(
    Array.from({ length: 11 }, (_, index) =>
      createDriver(prisma, { licenseExpiresOn: day(expiryOffset(index)) }),
    ),
  );
  await createDriver(prisma, { licenseExpiresOn: day(-1) });
  await createChecklist(
    prisma,
    { driverId: drivers[0].id, createdById: actorId },
    {
      vehicleId: vehicle.id,
      startedAt: new Date(now.getTime() - 25 * 3_600_000),
      brakes: 'BAD',
      hasIssues: true,
    },
  );
  await prisma.jobOrder.createMany({
    data: [
      { status: 'FOR_APPROVAL', submittedById: actorId },
      { status: 'FOR_APPROVAL', submittedById: other.id },
      {
        status: 'FOR_APPROVAL',
        submittedById: other.id,
        approvalEditorIds: [actorId],
      },
      { status: 'IN_PROGRESS' },
      { status: 'ON_HOLD' },
    ].map(({ status, submittedById, approvalEditorIds }, index) => ({
      number: 'JO-2026-009' + String(index),
      numberYear: 2026,
      numberSeq: 90 + index,
      dateRequested: day(0),
      vehicleId: vehicle.id,
      serviceType: 'REPAIR',
      complaint: 'Dashboard fixture',
      createdById: other.id,
      status: status as 'FOR_APPROVAL' | 'IN_PROGRESS' | 'ON_HOLD',
      submittedById,
      approvalEditorIds: approvalEditorIds ?? [],
    })),
  });
  const part = await prisma.sparePart.create({
    data: {
      name: 'Dashboard part',
      unit: 'PIECES',
      source: 'PURCHASED',
      condition: 'NEW',
      currentStock: 2,
      minimumStock: 2,
    },
  });
  const audit = app.get(AuditService);
  for (let index = 0; index < 11; index++) {
    await audit.record(prisma, {
      action: 'vehicle.created',
      entityType: 'Vehicle',
      entityId: vehicle.id,
      actorId,
    });
  }
  await audit.record(prisma, {
    action: 'user.created',
    entityType: 'User',
    entityId: other.id,
    actorId,
  });
  const response = await request(app.getHttpServer())
    .get('/api/v1/dashboard')
    .set('Cookie', Cookie)
    .expect(200);
  expect(dataOf(response.body)).toMatchObject({
    compliance: {
      upcoming: drivers.slice(0, 10).map(({ id }, index) => ({
        kind: 'DRIVER_LICENSE',
        recordId: id,
        status: index < 2 ? 'EXPIRING_SOON' : 'UPCOMING',
        dueDate: day(expiryOffset(index)).toISOString().slice(0, 10),
      })),
    },
    jobOrders: {
      awaitingApproval: 3,
      awaitingMyApproval: 1,
      inProgress: 1,
      onHold: 1,
    },
    checklists: { flagged: 1, overdue: 1 },
    lowStockParts: [
      { id: part.id, currentStock: '2.00', minimumStock: '2.00' },
    ],
  });
  const viewer = await dashboard('VIEWER');
  const viewerData = dataOf(viewer.body) as {
    recentActivity: { description: string }[];
  };
  expect(viewerData.recentActivity).toHaveLength(10);
  expect(
    new Set(viewerData.recentActivity.map(({ description }) => description)),
  ).toEqual(new Set(['Created vehicle']));
});
