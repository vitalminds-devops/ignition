import 'reflect-metadata';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { configureApp } from '#src/configure-app.js';
import type { UserRole } from '#src/generated/prisma/client.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { createSession } from './factories/session.factory.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { createDriver } from './factories/driver.factory.js';
import { createFile } from './factories/file.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { dataOf, errorOf } from './response-body.js';

const reports = {
  vehicles: ['Vehicles', 'Plate number'],
  compliance: ['Compliance', 'Plate number'],
  drivers: ['Drivers', 'Driver'],
  assignments: ['Assignments', 'Plate number'],
  'fuel-entries': ['Fuel entries', 'Purchase date'],
  'job-orders': ['Job orders', 'Job order'],
  'job-orders-with-materials': ['Materials', 'Job order'],
  'spare-parts': ['Spare parts', 'Part code'],
  'stock-ledger': ['Stock ledger', 'Movement date'],
  checklists: ['Checklists', 'Started at (Manila)'],
  'car-washes': ['Car washes', 'Wash date'],
  'vehicle-summary': ['Vehicles', 'Plate number'],
} as const;
// The longest event loop stall as a share of the export's duration, so CPU
// contention from parallel test files stretches both sides alike. Loading all
// rows at once stalled for over half the export; batches stay under 5% (#171).
const MAX_STALL_SHARE = 0.1;
const FIRST_DATA_ROW = 7;
const maintenance = new Set([
  'job-orders',
  'job-orders-with-materials',
  'spare-parts',
  'stock-ledger',
  'checklists',
  'car-washes',
]);

let app: NestExpressApplication;
let prisma: PrismaClient;
let vehicleId: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaClient);
  vehicleId = (await createCompanyVehicle(prisma)).id;
});

afterAll(async () => {
  await app.close();
});

function exportReport(
  type: string,
  cookie?: string,
  query: Record<string, string> = {},
) {
  const req = request(app.getHttpServer())
    .get('/api/v1/reports/' + type)
    .query(query);
  return cookie ? req.set('Cookie', cookie) : req;
}

function previewReport(
  type: string,
  cookie?: string,
  query: Record<string, string> = {},
) {
  const req = request(app.getHttpServer())
    .get('/api/v1/reports/' + type + '/preview')
    .query(query);
  return cookie ? req.set('Cookie', cookie) : req;
}

it('TC-RPT-02 samples the workbook in worksheet and row order', async () => {
  const { Cookie, id } = await createSession(app, 'ADMIN');
  const vehicle = await createCompanyVehicle(prisma);
  const query = { vehicleId: vehicle.id };
  const response = await previewReport('vehicle-summary', Cookie, query)
    .expect('Cache-Control', 'no-store')
    .expect(200);
  expect(
    await prisma.auditLog.count({
      where: { actorId: id, action: 'report.exported' },
    }),
  ).toBe(0);
  const book = await workbookOf(exportReport('vehicle-summary', Cookie, query));
  expect(dataOf(response.body)).toEqual({
    filters: {
      from: null,
      to: null,
      vehicleId: vehicle.id,
      plateNumber: vehicle.plateNumber,
    },
    sheets: book.worksheets.map((sheet) => {
      const headers = Object.values(sheet.getRow(6).values);
      return {
        name: sheet.name,
        headers,
        rows: Array.from({ length: sheet.rowCount - 6 }, (_, index) =>
          headers.map(
            (_, column) => sheet.getRow(7 + index).getCell(column + 1).value,
          ),
        ),
        hasMore: false,
      };
    }),
  });

  for (let i = 0; i < 21; i++) await createCompanyVehicle(prisma);
  const sample = await previewReport('vehicles', Cookie).expect(200);
  const vehicles = await workbookOf(exportReport('vehicles', Cookie));
  const sheet = vehicles.getWorksheet('Vehicles');
  if (!sheet) throw new Error('The Vehicles worksheet is missing.');
  const headers = Object.values(sheet.getRow(6).values);
  expect(dataOf(sample.body)).toMatchObject({
    sheets: [
      {
        name: 'Vehicles',
        rows: Array.from({ length: 20 }, (_, index) =>
          headers.map(
            (_, column) => sheet.getRow(7 + index).getCell(column + 1).value,
          ),
        ),
        hasMore: true,
      },
    ],
  });
});

it('TC-RPT-03 applies export permissions, masking, and validation to previews', async () => {
  const { Cookie } = await createSession(app, 'VIEWER');
  const maintenanceUser = await createSession(app, 'MAINTENANCE_OFFICER');
  await previewReport('drivers').expect(401);
  await previewReport('drivers', maintenanceUser.Cookie).expect(403);
  await previewReport('job-orders', maintenanceUser.Cookie).expect(200);
  await previewReport('vehicle-summary', Cookie).expect(400);
  await previewReport('vehicles', Cookie, {
    from: '2026-12-02',
    to: '2026-12-01',
  }).expect(400);
  const driver = await createDriver(prisma, { lastName: 'Preview Fixture' });
  const response = await previewReport('drivers', Cookie).expect(200);
  const previewJson = JSON.stringify(dataOf(response.body));
  expect(previewJson).toContain('••••' + driver.licenseNumber.slice(-4));
  expect(previewJson).not.toContain(driver.licenseNumber);
});

async function workbookOf(req: ReturnType<typeof exportReport>) {
  return parseWorkbook(await downloadOf(req));
}

async function parseWorkbook(body: Buffer) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(body as unknown as Parameters<typeof book.xlsx.load>[0]);
  return book;
}

async function downloadOf(req: ReturnType<typeof exportReport>) {
  const response = await req
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        callback(null, Buffer.concat(chunks));
      });
      res.on('error', (error: Error) => {
        callback(error, null);
      });
    })
    .expect(200);
  expect(response.headers['content-type']).toContain('spreadsheetml.sheet');
  expect(response.headers['content-disposition']).toMatch(
    /attachment;.*\.xlsx/,
  );
  return response.body as Buffer;
}

it.each<UserRole>([
  'ADMIN',
  'FLEET_OFFICER',
  'VIEWER',
  'MAINTENANCE_OFFICER',
  'DRIVER',
])(
  'TC-RPT-01 generates readable sheets and enforces the %s report permissions',
  async (role) => {
    const { Cookie, id } = await createSession(app, role);
    let exported = 0;
    for (const [type, [sheetName, firstHeader]] of Object.entries(reports)) {
      const query: Record<string, string> =
        type === 'vehicle-summary' ? { vehicleId } : {};
      const req = exportReport(type, Cookie, query);
      if (
        role === 'DRIVER' ||
        (role === 'MAINTENANCE_OFFICER' && !maintenance.has(type))
      ) {
        await req.expect(403);
        continue;
      }
      const book = await workbookOf(req);
      const sheet = book.getWorksheet(sheetName);
      expect(sheet?.getCell('A6').value).toBe(firstHeader);
      if (type === 'vehicle-summary') {
        expect(book.worksheets.map(({ name }) => name)).toEqual([
          'Vehicles',
          'Compliance',
          'Drivers',
          'Assignments',
          'Fuel entries',
          'Fuel efficiency',
          'Job orders',
          'Materials',
          'Spare parts',
          'Stock ledger',
          'Checklists',
          'Car washes',
        ]);
      }
      exported++;
    }
    expect(
      await prisma.auditLog.count({
        where: { actorId: id, action: 'report.exported', entityType: 'Report' },
      }),
    ).toBe(exported);
  },
);

it('applies vehicle and dates to the export and prints the applied filters', async () => {
  const { Cookie } = await createSession(app, 'ADMIN');
  const vehicle = await createCompanyVehicle(prisma);
  const driver = await createDriver(prisma);
  const { id } = await createSession(app, 'ADMIN');
  const startedAt = new Date('2026-12-01T16:00:00.000Z');
  await prisma.assignment.create({
    data: {
      vehicleId: vehicle.id,
      driverId: driver.id,
      startedAt,
      startedById: id,
    },
  });
  const book = await workbookOf(
    exportReport('assignments', Cookie, {
      vehicleId: vehicle.id,
      from: '2026-12-02',
      to: '2026-12-02',
    }),
  );
  const sheet = book.getWorksheet('Assignments');
  if (!sheet) throw new Error('The Assignments worksheet is missing.');
  expect(sheet.getCell('B2').value).toBe('2026-12-02');
  expect(sheet.getCell('B3').value).toBe('2026-12-02');
  expect(sheet.getCell('B4').value).toBe(vehicle.plateNumber);
  expect(sheet.getCell('A7').value).toBe(vehicle.plateNumber);
  expect(sheet.rowCount).toBe(7);
  const before = await workbookOf(
    exportReport('assignments', Cookie, {
      vehicleId: vehicle.id,
      to: '2026-12-01',
    }),
  );
  expect(before.getWorksheet('Assignments')?.rowCount).toBe(6);
  const preview = await previewReport('assignments', Cookie, {
    vehicleId: vehicle.id,
    from: '2026-12-02',
    to: '2026-12-02',
  }).expect(200);
  expect(dataOf(preview.body)).toMatchObject({
    filters: {
      from: '2026-12-02',
      to: '2026-12-02',
      vehicleId: vehicle.id,
      plateNumber: vehicle.plateNumber,
    },
    sheets: [
      {
        name: 'Assignments',
        rows: [
          Object.values(sheet.getRow(6).values).map(
            (_, index) => sheet.getRow(7).getCell(index + 1).value,
          ),
        ],
        hasMore: false,
      },
    ],
  });
});

it('masks private fields for Viewer and omits license images from all workbooks', async () => {
  const driver = await createDriver(prisma, { lastName: 'Masking Fixture' });
  const find = (book: ExcelJS.Workbook) => {
    const sheet = book.getWorksheet('Drivers');
    if (!sheet) throw new Error('The Drivers worksheet is missing.');
    const row = sheet
      .getRows(7, sheet.rowCount - 6)
      ?.find(
        (row) =>
          row.getCell(1).value === `${driver.firstName} ${driver.lastName}`,
      );
    return { sheet, row };
  };
  for (const role of ['VIEWER', 'FLEET_OFFICER', 'ADMIN'] as const) {
    const { Cookie } = await createSession(app, role);
    const { sheet, row } = find(
      await workbookOf(exportReport('drivers', Cookie)),
    );
    expect(row).toBeDefined();
    const headers = sheet.getRow(6).values;
    expect(
      Object.values(headers)
        .filter((header): header is string => typeof header === 'string')
        .join(' '),
    ).not.toMatch(/image|photo|file/i);
    const expected =
      role === 'VIEWER'
        ? '••••' + driver.licenseNumber.slice(-4)
        : driver.licenseNumber;
    expect(row?.getCell(5).value).toBe(expected);
    if (role === 'VIEWER') {
      expect(row?.getCell(3).value).toMatch(/^••••.{4}$/u);
      expect(row?.getCell(4).value).toMatch(/^••••.{4}$/u);
    }
  }
});

it('requires a vehicle for the summary and authenticates exports', async () => {
  const { Cookie } = await createSession(app, 'ADMIN');
  await exportReport('vehicles').expect(401);
  const missing = await exportReport('vehicle-summary', Cookie).expect(400);
  expect(errorOf(missing.body)).toMatchObject({ code: 'VALIDATION_FAILED' });
});

it('uses the displayed renewal expiry for the compliance export date range', async () => {
  const { Cookie, id } = await createSession(app, 'ADMIN');
  const vehicle = await createCompanyVehicle(prisma);
  const today = Date.parse(manilaDate(new Date()));
  const day = (offset: number) => new Date(today + offset * 86_400_000);
  for (const [start, end] of [
    [-60, 10],
    [11, 365],
  ]) {
    const file = await createFile(prisma, id, {
      category: 'COMPLIANCE_DOCUMENT',
    });
    await prisma.compliancePeriod.create({
      data: {
        type: 'REGISTRATION',
        vehicleId: vehicle.id,
        documentFileId: file.id,
        referenceNumber: 'TEST-REG-' + String(end),
        startDate: day(start),
        endDate: day(end),
      },
    });
  }
  const reportOn = (offset: number) => {
    const expiry = day(offset).toISOString().slice(0, 10);
    return workbookOf(
      exportReport('compliance', Cookie, {
        from: expiry,
        to: expiry,
        vehicleId: vehicle.id,
      }),
    );
  };
  const oldPeriod = await reportOn(10);
  expect(oldPeriod.getWorksheet('Compliance')?.rowCount).toBe(6);
  const renewal = await reportOn(365);
  expect(renewal.getWorksheet('Compliance')?.getCell('D7').value).toBe(
    day(365).toISOString().slice(0, 10),
  );
});

it('exports approved orders, receipts, materials, and per-vehicle fuel efficiency', async () => {
  const { Cookie, id } = await createSession(app, 'MAINTENANCE_OFFICER');
  const office = await createSession(app, 'FLEET_OFFICER');
  const order = await prisma.jobOrder.create({
    data: {
      number: 'JO-2026-0012',
      numberYear: 2026,
      numberSeq: 12,
      status: 'APPROVED',
      serviceType: 'REPAIR',
      vehicleId,
      dateRequested: new Date('2026-11-01'),
      approvedAt: new Date('2026-11-02'),
      approvedById: office.id,
      complaint: 'Repair fixture',
      createdById: id,
    },
  });
  const receipt = await createFile(prisma, id, {
    category: 'JOB_ORDER_RECEIPT',
  });
  await prisma.jobOrderReceipt.create({
    data: { jobOrderId: order.id, fileId: receipt.id, uploadedById: id },
  });
  await prisma.jobOrderMaterial.create({
    data: {
      jobOrderId: order.id,
      lineNo: 1,
      description: 'Replacement belt',
      quantity: 2,
      unit: 'Pieces',
      unitPrice: 100,
      lineTotal: 200,
    },
  });
  const jobs = await workbookOf(
    exportReport('job-orders-with-materials', Cookie, { vehicleId }),
  );
  const job = jobs.getWorksheet('Job orders');
  const material = jobs.getWorksheet('Materials');
  expect(job?.getCell('A7').value).toBe(order.number);
  expect(job?.getCell('F7').value).toBe('Approved');
  expect(job?.getCell('G7').value).toBe('Test User');
  expect(job?.getCell('I7').value).toBe(1);
  expect(material?.getCell('G7').value).toBe('Replacement belt');
  expect(material?.getCell('K7').value).toBe(200);

  const [station, department, site] = await Promise.all([
    createLookupValue(prisma, { type: 'FUEL_STATION' }),
    createLookupValue(prisma, { type: 'DEPARTMENT' }),
    createLookupValue(prisma, { type: 'SITE_AREA' }),
  ]);
  const fields = {
    consumerType: 'VEHICLE' as const,
    vehicleId,
    poNumber: 'REPORT-TEST',
    poAmount: 500,
    fuelStationId: station.id,
    departmentId: department.id,
    siteAreaId: site.id,
  };
  await prisma.fuelEntry.createMany({
    data: [
      {
        ...fields,
        purchaseDate: new Date('2026-10-31'),
        odometer: 100,
        actualAmount: 500,
        liters: 10,
      },
      {
        ...fields,
        purchaseDate: new Date('2026-11-01'),
        odometer: 190,
        actualAmount: 480,
        liters: 12,
      },
    ],
  });
  const fuel = await workbookOf(
    exportReport('fuel-entries', office.Cookie, {
      vehicleId,
      from: '2026-11-01',
    }),
  );
  expect(fuel.getWorksheet('Fuel entries')?.getCell('J7').value).toBe(40);
  expect(fuel.getWorksheet('Fuel efficiency')?.getCell('D7').value).toBe(7.5);

  await prisma.fuelEntry.createMany({
    data: [
      {
        ...fields,
        poNumber: 'PRECISION-EXACT',
        purchaseDate: new Date('2026-11-02'),
        odometer: 191,
        actualAmount: '9999999999999999.99',
        liters: '0.008',
      },
      {
        ...fields,
        poNumber: 'PRECISION-ROUND-TRIP',
        purchaseDate: new Date('2026-11-03'),
        odometer: 192,
        actualAmount: '1234567890123456.00',
        liters: '1.000',
      },
      {
        ...fields,
        poNumber: 'PRECISION-NUMERIC',
        purchaseDate: new Date('2026-11-04'),
        odometer: 193,
        actualAmount: '1234567890123.45',
        liters: '1.000',
      },
    ],
  });
  const preciseFuel = await workbookOf(
    exportReport('fuel-entries', office.Cookie, {
      vehicleId,
      from: '2026-11-02',
    }),
  );
  const prices = preciseFuel
    .getWorksheet('Fuel entries')
    ?.getColumn('J').values;
  expect(prices?.slice(7)).toEqual([
    1234567890123.45,
    '1234567890123456.00',
    '1249999999999999998.75',
  ]);
});

it('TC-39.3 accepts 50,000 data rows and rejects 50,001 before auditing or streaming', async () => {
  const { Cookie, id } = await createSession(app, 'ADMIN');
  const largeReportDay = '2020-01-15';
  await prisma.$executeRaw`
    INSERT INTO drivers (id, first_name, last_name, birthdate, contact_number, license_number,
      license_key, license_type, license_issued_on, license_expires_on, created_at, updated_at)
    SELECT gen_random_uuid(), 'Volume', 'Fixture', '1990-01-01', '+639100000000',
      'VOLUME-' || n, 'VOLUME-' || n, 'PROFESSIONAL', '2020-01-01', '2035-01-01',
      ${largeReportDay}::date - CASE WHEN n = 50001 THEN 1 ELSE 0 END, now()
    FROM generate_series(1, 50001) AS n
  `;
  const tooLarge = await exportReport('drivers', Cookie).expect(422);
  expect(errorOf(tooLarge.body)).toMatchObject({ code: 'REPORT_TOO_LARGE' });
  expect(
    await prisma.auditLog.count({
      where: { actorId: id, action: 'report.exported' },
    }),
  ).toBe(0);
  // supertest serves the app in this process, so the histogram sees any
  // stretch where the export blocks other requests (#171).
  const eventLoopDelay = monitorEventLoopDelay();
  eventLoopDelay.enable();
  const started = performance.now();
  const body = await downloadOf(
    exportReport('drivers', Cookie, {
      from: largeReportDay,
      to: largeReportDay,
    }),
  );
  const elapsedMs = performance.now() - started;
  eventLoopDelay.disable();
  expect(eventLoopDelay.max / 1e6).toBeLessThan(elapsedMs * MAX_STALL_SHARE);
  const sheet = (await parseWorkbook(body)).getWorksheet('Drivers');
  expect(sheet?.rowCount).toBe(50_006);
  const licenses = new Set(sheet?.getColumn(5).values.slice(FIRST_DATA_ROW));
  expect(licenses.size).toBe(50_000);
}, 60_000);

it('TC-39.3 applies the row cap across the order and material sheets together', async () => {
  const { Cookie, id } = await createSession(app, 'MAINTENANCE_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const order = await prisma.jobOrder.create({
    data: {
      number: 'JO-2026-0090',
      numberYear: 2026,
      numberSeq: 90,
      vehicleId: vehicle.id,
      serviceType: 'REPAIR',
      dateRequested: new Date('2026-11-01'),
      complaint: 'Volume fixture',
      createdById: id,
    },
  });
  await prisma.$executeRaw`
    INSERT INTO job_order_materials (
      id, job_order_id, line_no, description, quantity, unit, unit_price, line_total, updated_at
    )
    SELECT gen_random_uuid(), ${order.id}::uuid, n, 'Material fixture', 1, 'Pieces', 1, 1, now()
    FROM generate_series(1, 50000) AS n
  `;
  const result = await exportReport('job-orders-with-materials', Cookie, {
    vehicleId: vehicle.id,
  }).expect(422);
  expect(errorOf(result.body)).toMatchObject({ code: 'REPORT_TOO_LARGE' });
  expect(
    await prisma.auditLog.count({
      where: { actorId: id, action: 'report.exported' },
    }),
  ).toBe(0);
}, 30_000);
