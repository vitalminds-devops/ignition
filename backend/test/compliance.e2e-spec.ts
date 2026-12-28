import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { CLOCK } from '#src/common/clock.js';
import { configureApp } from '#src/configure-app.js';
import { FilesService } from '#src/files/files.service.js';
import type { User, UserRole, Vehicle } from '#src/generated/prisma/client.js';
import type { ComplianceType } from '#src/generated/prisma/enums.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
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
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
// Noon in Manila on 30 Nov 2026, so "today" is fixed for every test.
const NOW = new Date('2026-11-30T04:00:00.000Z');
const PDF = Buffer.from('%PDF-1.4\n% synthetic test document\n%%EOF\n');
let app: NestExpressApplication;
let passwordHash: string;

type Session = { Cookie: string; 'X-CSRF-Token': string };
interface PeriodBody {
  id: string;
  status: string;
  coverage: string | null;
  document: { id: string };
  crDocument: { id: string } | null;
}
interface ComplianceBody {
  overall: string;
  registration: {
    status: string;
    endDate: string | null;
    daysLeft: number | null;
  };
  insurance: { status: string };
  topLoad: { status: string; endDate: string | null };
}

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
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

async function sessionFor(role: UserRole): Promise<Session> {
  const user: User = await createUser(prisma, { role, passwordHash });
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

async function uploadDocument(
  session: Session,
  type: ComplianceType = 'REGISTRATION',
): Promise<string> {
  const response = await http()
    .post(api + '/files')
    .set(session)
    .field('category', 'COMPLIANCE_DOCUMENT')
    .field('complianceType', type)
    .attach('file', PDF, 'or-cr.pdf')
    .expect(201);
  return (dataOf(response.body) as { id: string }).id;
}

async function addPeriod(
  session: Session,
  vehicle: Vehicle,
  fields: {
    type?: ComplianceType;
    startDate: string;
    endDate: string;
    documentFileId?: string;
    /** Registration gets a fresh CR unless one is given; `null` leaves it out. */
    crDocumentFileId?: string | null;
  },
  status: number,
): Promise<request.Response> {
  const { crDocumentFileId: cr, ...rest } = fields;
  const documentFileId =
    fields.documentFileId ?? (await uploadDocument(session, fields.type));
  const crDocumentFileId =
    cr === undefined && (fields.type ?? 'REGISTRATION') === 'REGISTRATION'
      ? await uploadDocument(session)
      : (cr ?? undefined);
  return http()
    .post(`${api}/vehicles/${vehicle.id}/compliance-periods`)
    .set(session)
    .send({
      type: 'REGISTRATION',
      referenceNumber: 'REG-' + randomUUID().slice(0, 8),
      ...rest,
      documentFileId,
      crDocumentFileId,
    })
    .expect(status);
}

async function complianceOf(
  session: Session,
  vehicle: Vehicle,
): Promise<ComplianceBody> {
  const response = await http()
    .get(`${api}/vehicles/${vehicle.id}`)
    .set(session)
    .expect(200);
  return (dataOf(response.body) as { compliance: ComplianceBody }).compliance;
}

it('returns 401 without a session', async () => {
  await http()
    .get(api + '/compliance')
    .expect(401);
});

it('rejects year zero on create and correction and stores calendar days through year 9999', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const type = 'INSURANCE';
  const documentFileId = await uploadDocument(fleet, type);
  const dates = { startDate: '1800-05-17', endDate: '9999-12-31' };
  for (const field of ['startDate', 'endDate'] as const) {
    const refused = await addPeriod(
      fleet,
      vehicle,
      {
        type,
        documentFileId,
        ...dates,
        [field]: '0000-01-01',
      },
      400,
    );
    expect(errorOf(refused.body).details).toContainEqual(
      expect.objectContaining({
        field,
        message: 'Use a date from year 0001 through 9999.',
      }),
    );
    expect(
      await prisma.compliancePeriod.count({ where: { vehicleId: vehicle.id } }),
    ).toBe(0);
  }
  const saved = await addPeriod(
    fleet,
    vehicle,
    {
      type,
      documentFileId,
      startDate: '1800-05-17',
      endDate: '9999-12-31',
    },
    201,
  );
  expect(dataOf(saved.body)).toMatchObject({
    startDate: '1800-05-17',
    endDate: '9999-12-31',
  });
  const { id } = dataOf(saved.body) as PeriodBody;
  const patch = (body: object) =>
    http().patch(`${api}/compliance-periods/${id}`).set(fleet).send(body);
  for (const field of ['startDate', 'endDate'] as const) {
    const correction = await patch({ [field]: '0000-01-01' }).expect(400);
    expect(errorOf(correction.body).details).toMatchObject([{ field }]);
  }
  await expect(
    prisma.compliancePeriod.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({
    startDate: new Date(dates.startDate),
    endDate: new Date(dates.endDate),
    documentFileId,
  });
  expect(
    dataOf((await patch({ startDate: '0001-01-01' }).expect(200)).body),
  ).toMatchObject({ startDate: '0001-01-01', endDate: dates.endDate });
  for (const correction of [
    { endDate: '0001-01-01' },
    { startDate: '9999-12-31' },
  ]) {
    const refused = await patch(correction).expect(400);
    expect(errorOf(refused.body).details).toContainEqual(
      expect.objectContaining({
        field: 'endDate',
        message: 'End date must be after the start date',
      }),
    );
  }
  await expect(
    prisma.compliancePeriod.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({
    startDate: new Date('0001-01-01'),
    endDate: new Date(dates.endDate),
    documentFileId,
  });
});

it('saves a period with its document and updates compliance (TC-09.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const response = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-06-01',
      endDate: '2027-05-31',
    },
    201,
  );
  const period = dataOf(response.body) as PeriodBody;
  expect(period).toMatchObject({
    vehicleId: vehicle.id,
    type: 'REGISTRATION',
    startDate: '2026-06-01',
    endDate: '2027-05-31',
    status: 'ACTIVE',
    coverage: 'ACTIVE',
    document: { category: 'COMPLIANCE_DOCUMENT', mimeType: 'application/pdf' },
    voidedBy: null,
  });
  expect(await complianceOf(fleet, vehicle)).toMatchObject({
    overall: 'MISSING',
    registration: { status: 'ACTIVE', endDate: '2027-05-31', daysLeft: 182 },
    insurance: { status: 'MISSING' },
  });
  await addPeriod(
    fleet,
    vehicle,
    {
      type: 'INSURANCE',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
    },
    201,
  );
  expect((await complianceOf(fleet, vehicle)).overall).toBe('COMPLIANT');
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: period.id, action: 'compliance_period.created' },
  });
  expect(event.entityType).toBe('CompliancePeriod');
});

it('requires the OR and the CR on a registration period (TC-09.5)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const dates = { startDate: '2026-01-01', endDate: '2026-12-31' };
  const missing = await addPeriod(
    fleet,
    vehicle,
    { ...dates, crDocumentFileId: null },
    400,
  );
  expect(errorOf(missing.body).details).toEqual([
    { field: 'crDocumentFileId', message: 'Attach the CR.' },
  ]);
  const same = await uploadDocument(fleet);
  const duplicate = await addPeriod(
    fleet,
    vehicle,
    { ...dates, documentFileId: same, crDocumentFileId: same },
    400,
  );
  expect(errorOf(duplicate.body).details).toEqual([
    {
      field: 'crDocumentFileId',
      message: 'Use different files for the OR and the CR.',
    },
  ]);
  const [or, cr] = await Promise.all([
    uploadDocument(fleet),
    uploadDocument(fleet),
  ]);
  const created = await addPeriod(
    fleet,
    vehicle,
    { ...dates, documentFileId: or, crDocumentFileId: cr },
    201,
  );
  expect(dataOf(created.body)).toMatchObject({
    document: { id: or },
    crDocument: { id: cr, category: 'COMPLIANCE_DOCUMENT' },
  });
});

it('keeps one document on insurance periods (TC-09.5)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const dates = { type: 'INSURANCE' as const, startDate: '2026-01-01' };
  const refused = await addPeriod(
    fleet,
    vehicle,
    {
      ...dates,
      endDate: '2026-12-31',
      crDocumentFileId: await uploadDocument(fleet),
    },
    400,
  );
  expect(errorOf(refused.body).details).toEqual([
    {
      field: 'crDocumentFileId',
      message: 'Insurance periods have one document.',
    },
  ]);
  const created = await addPeriod(
    fleet,
    vehicle,
    { ...dates, endDate: '2026-12-31' },
    201,
  );
  const period = dataOf(created.body) as PeriodBody;
  expect(period.crDocument).toBeNull();
  const edit = await http()
    .patch(`${api}/compliance-periods/${period.id}`)
    .set(fleet)
    .send({ crDocumentFileId: await uploadDocument(fleet) })
    .expect(400);
  expect(errorOf(edit.body).details).toEqual([
    {
      field: 'crDocumentFileId',
      message: 'Insurance periods have one document.',
    },
  ]);
});

it('reads an old registration period with its file as the OR and asks for the CR on edit (TC-09.5)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const file = await uploadDocument(fleet);
  const old = await prisma.compliancePeriod.create({
    data: {
      vehicleId: vehicle.id,
      type: 'REGISTRATION',
      referenceNumber: 'OLD-1',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-12-31'),
      documentFileId: file,
    },
  });
  const list = await http()
    .get(`${api}/vehicles/${vehicle.id}/compliance-periods`)
    .set(fleet)
    .expect(200);
  expect(dataOf(list.body)).toMatchObject([
    { id: old.id, document: { id: file }, crDocument: null },
  ]);
  const refused = await http()
    .patch(`${api}/compliance-periods/${old.id}`)
    .set(fleet)
    .send({ endDate: '2027-01-15' })
    .expect(400);
  expect(errorOf(refused.body).details).toEqual([
    { field: 'crDocumentFileId', message: 'Attach the CR.' },
  ]);
  const sameAsOr = await http()
    .patch(`${api}/compliance-periods/${old.id}`)
    .set(fleet)
    .send({ crDocumentFileId: file })
    .expect(400);
  expect(errorOf(sameAsOr.body).details).toEqual([
    {
      field: 'crDocumentFileId',
      message: 'Use different files for the OR and the CR.',
    },
  ]);
  const cr = await uploadDocument(fleet);
  const saved = await http()
    .patch(`${api}/compliance-periods/${old.id}`)
    .set(fleet)
    .send({ endDate: '2027-01-15', crDocumentFileId: cr })
    .expect(200);
  expect(dataOf(saved.body)).toMatchObject({
    endDate: '2027-01-15',
    document: { id: file },
    crDocument: { id: cr },
  });
});

it('refuses an end date on or before the start date (TC-09.2)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const response = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-06-01',
      endDate: '2026-06-01',
    },
    400,
  );
  expect(errorOf(response.body).details).toMatchObject([
    { field: 'endDate', message: 'End date must be after the start date' },
  ]);
});

it('refuses an overlap with the conflicting dates, allowing a renewal on the end date (TC-09.3, TC-10.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2025-12-10',
      endDate: '2026-12-10',
    },
    201,
  );
  const overlap = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-12-01',
      endDate: '2027-12-01',
    },
    422,
  );
  expect(errorOf(overlap.body)).toMatchObject({
    code: 'PERIOD_OVERLAP',
    message: 'Overlaps the period from 2025-12-10 to 2026-12-10.',
  });
  await addPeriod(
    fleet,
    vehicle,
    {
      type: 'INSURANCE',
      startDate: '2026-12-01',
      endDate: '2027-12-01',
    },
    201,
  );
  const renewal = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-12-10',
      endDate: '2027-12-10',
    },
    201,
  );
  expect(dataOf(renewal.body)).toMatchObject({ coverage: 'UPCOMING' });
});

it('refuses a missing, wrong, reused, or fake document (TC-09.4)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await http()
    .post(`${api}/vehicles/${vehicle.id}/compliance-periods`)
    .set(fleet)
    .send({
      type: 'REGISTRATION',
      referenceNumber: 'R',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    })
    .expect(400);
  const used = await uploadDocument(fleet);
  await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2025-01-01',
      endDate: '2025-06-30',
      documentFileId: used,
    },
    201,
  );
  const reused = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2025-07-01',
      endDate: '2025-12-31',
      documentFileId: used,
    },
    422,
  );
  expect(errorOf(reused.body).code).toBe('FILE_CATEGORY_MISMATCH');
  const unknown = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-01-01',
      endDate: '2026-06-30',
      documentFileId: randomUUID(),
    },
    422,
  );
  expect(errorOf(unknown.body).code).toBe('FILE_CATEGORY_MISMATCH');
  const unknownCr = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-01-01',
      endDate: '2026-06-30',
      crDocumentFileId: randomUUID(),
    },
    422,
  );
  expect(errorOf(unknownCr.body).code).toBe('FILE_CATEGORY_MISMATCH');
  const fake = await http()
    .post(api + '/files')
    .set(fleet)
    .field('category', 'COMPLIANCE_DOCUMENT')
    .field('complianceType', 'REGISTRATION')
    .attach('file', Buffer.from('<html></html>'), 'or-cr.pdf')
    .expect(422);
  expect(errorOf(fake.body).code).toBe('FILE_TYPE_NOT_ALLOWED');
});

it('keeps coverage continuous into an Upcoming renewal (TC-10.2)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2025-12-11',
      endDate: '2026-12-10',
    },
    201,
  );
  expect((await complianceOf(fleet, vehicle)).registration.status).toBe(
    'EXPIRING_SOON',
  );
  await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-12-11',
      endDate: '2027-12-10',
    },
    201,
  );
  expect((await complianceOf(fleet, vehicle)).registration).toEqual({
    status: 'ACTIVE',
    endDate: '2027-12-10',
    daysLeft: 375,
  });
});

it('corrects a period and keeps the replaced document (TC-11.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const viewer = await sessionFor('VIEWER');
  const vehicle = await createCompanyVehicle(prisma);
  const created = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    },
    201,
  );
  const period = dataOf(created.body) as PeriodBody;
  const insurance = await uploadDocument(fleet, 'INSURANCE');
  const mismatch = await http()
    .patch(`${api}/compliance-periods/${period.id}`)
    .set(fleet)
    .send({ documentFileId: insurance })
    .expect(422);
  expect(errorOf(mismatch.body).code).toBe('FILE_CATEGORY_MISMATCH');
  const replacement = await uploadDocument(fleet);
  const updated = await http()
    .patch(`${api}/compliance-periods/${period.id}`)
    .set(fleet)
    .send({ endDate: '2027-01-15', documentFileId: replacement })
    .expect(200);
  expect(dataOf(updated.body)).toMatchObject({
    endDate: '2027-01-15',
    document: { id: replacement },
  });
  const event = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: period.id, action: 'compliance_period.updated' },
  });
  expect(event.changes).toMatchObject({
    endDate: { from: '2026-12-31', to: '2027-01-15' },
    documentFileId: { from: period.document.id, to: replacement },
  });
  const oldCr = String(period.crDocument?.id);
  const newCr = await uploadDocument(fleet);
  const crUpdated = await http()
    .patch(`${api}/compliance-periods/${period.id}`)
    .set(fleet)
    .send({ crDocumentFileId: newCr })
    .expect(200);
  expect(dataOf(crUpdated.body)).toMatchObject({
    document: { id: replacement },
    crDocument: { id: newCr },
  });
  const crEvent = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: period.id, action: 'compliance_period.updated' },
    orderBy: { createdAt: 'desc' },
  });
  expect(crEvent.changes).toMatchObject({
    crDocumentFileId: { from: oldCr, to: newCr },
  });
  await app
    .get(FilesService)
    .removeOrphans(new Date(Date.now() + 3 * 86_400_000));
  await http()
    .get(`${api}/files/${period.document.id}`)
    .set(viewer)
    .expect(200);
  await http().get(`${api}/files/${oldCr}`).set(viewer).expect(200);
});

it('voids a period, which stops counting, stays listed, and is locked (TC-11.2, TC-BR-10)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const created = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-01-01',
      endDate: '2027-06-30',
    },
    201,
  );
  const period = dataOf(created.body) as PeriodBody;
  await http()
    .post(`${api}/compliance-periods/${period.id}/void`)
    .set(fleet)
    .send({ reason: ' ' })
    .expect(400);
  const voided = await http()
    .post(`${api}/compliance-periods/${period.id}/void`)
    .set(fleet)
    .send({ reason: 'Entered for the wrong vehicle' })
    .expect(200);
  expect(dataOf(voided.body)).toMatchObject({
    status: 'VOIDED',
    coverage: null,
    voidReason: 'Entered for the wrong vehicle',
    voidedBy: { name: 'Test User' },
  });
  expect((await complianceOf(fleet, vehicle)).registration.status).toBe(
    'MISSING',
  );
  const listed = await http()
    .get(`${api}/vehicles/${vehicle.id}/compliance-periods`)
    .set(fleet)
    .query({ status: 'VOIDED' })
    .expect(200);
  expect(dataOf(listed.body)).toMatchObject([
    { id: period.id, status: 'VOIDED' },
  ]);
  const edit = await http()
    .patch(`${api}/compliance-periods/${period.id}`)
    .set(fleet)
    .send({ referenceNumber: 'X' })
    .expect(422);
  expect(errorOf(edit.body).code).toBe('PERIOD_VOIDED');
  await http()
    .post(`${api}/compliance-periods/${period.id}/void`)
    .set(fleet)
    .send({ reason: 'Again' })
    .expect(422);
  await http().get(`${api}/files/${period.document.id}`).set(fleet).expect(200);
  await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-01-01',
      endDate: '2027-06-30',
    },
    201,
  );
});

it('serves a period document only to roles that may see the vehicle (TC-12.2)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const created = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    },
    201,
  );
  const { document, crDocument } = dataOf(created.body) as PeriodBody;
  const crId = String(crDocument?.id);
  await http()
    .get(`${api}/files/${document.id}`)
    .set(await sessionFor('VIEWER'))
    .expect(200);
  await http()
    .get(`${api}/files/${crId}`)
    .set(await sessionFor('VIEWER'))
    .expect(200);
  const driverCr = await http()
    .get(`${api}/files/${crId}`)
    .set(await sessionFor('DRIVER'));
  expect([403, 404]).toContain(driverCr.status);
  await http().get(`${api}/files/${crId}`).expect(401);
  await http()
    .get(`${api}/files/${document.id}`)
    .set(await sessionFor('MAINTENANCE_OFFICER'))
    .expect(200);
  const driver = await http()
    .get(`${api}/files/${document.id}`)
    .set(await sessionFor('DRIVER'));
  expect([403, 404]).toContain(driver.status);
  await http().get(`${api}/files/${document.id}`).expect(401);
});

it('lists compliance most urgent first, with filters, leaving out Disposed vehicles (TC-12.1)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const brand = 'Brand ' + randomUUID();
  const compliant = await createCompanyVehicle(prisma, { brand });
  const expiring = await createCompanyVehicle(prisma, { brand });
  const missing = await createCompanyVehicle(prisma, { brand });
  await createCompanyVehicle(prisma, {
    brand,
    manualStatus: 'DISPOSED',
    manualStatusReason: 'Sold',
  });
  for (const type of ['REGISTRATION', 'INSURANCE'] as const) {
    await addPeriod(
      fleet,
      compliant,
      {
        type,
        startDate: '2026-01-01',
        endDate: '2027-06-30',
      },
      201,
    );
    await addPeriod(
      fleet,
      expiring,
      {
        type,
        startDate: '2026-01-01',
        endDate: '2026-12-15',
      },
      201,
    );
  }
  const viewer = await sessionFor('VIEWER');
  const all = await http()
    .get(api + '/compliance')
    .set(viewer)
    .query({ q: brand })
    .expect(200);
  expect(
    (dataOf(all.body) as { vehicle: { id: string }; overall: string }[]).map(
      (row) => [row.vehicle.id, row.overall],
    ),
  ).toEqual([
    [missing.id, 'MISSING'],
    [expiring.id, 'EXPIRING_SOON'],
    [compliant.id, 'COMPLIANT'],
  ]);
  const filtered = await http()
    .get(api + '/compliance')
    .set(viewer)
    .query({ q: brand, type: 'INSURANCE', status: 'EXPIRING_SOON' })
    .expect(200);
  expect(filtered.body).toMatchObject({
    data: [
      {
        vehicle: { id: expiring.id },
        insurance: { status: 'EXPIRING_SOON', daysLeft: 15 },
      },
    ],
    meta: { totalItems: 1 },
  });
  const overall = await http()
    .get(api + '/compliance')
    .set(viewer)
    .query({ q: brand, overall: 'COMPLIANT' })
    .expect(200);
  expect(dataOf(overall.body)).toMatchObject([
    { vehicle: { id: compliant.id } },
  ]);
  await http()
    .get(api + '/compliance')
    .set(viewer)
    .query({ status: 'ACTIVE' })
    .expect(400);
  const byVehicle = await http()
    .get(api + '/vehicles')
    .set(viewer)
    .query({ q: brand, compliance: 'EXPIRING_SOON' })
    .expect(200);
  expect(dataOf(byVehicle.body)).toMatchObject([{ id: expiring.id }]);
  await prisma.vehicle.update({
    where: { id: expiring.id },
    data: {
      manualStatus: 'DISPOSED',
      manualStatusReason: 'Test sale',
      manualStatusSetAt: new Date(),
    },
  });
  const listed = (query: object) =>
    http()
      .get(api + '/vehicles')
      .set(viewer)
      .query({ q: brand, compliance: 'EXPIRING_SOON', ...query })
      .expect(200);
  expect(dataOf((await listed({})).body)).toEqual([]);
  expect(dataOf((await listed({ status: 'DISPOSED' })).body)).toMatchObject([
    { id: expiring.id },
  ]);
});

it('saves a new vehicle with its first periods, or nothing (TC-04.4)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const [company, category] = await Promise.all([
    createLookupValue(prisma, { type: 'VEHICLE_COMPANY' }),
    createLookupValue(prisma, { type: 'VEHICLE_CATEGORY' }),
  ]);
  const body = (initialPeriods: unknown[]) => ({
    ownership: 'COMPANY',
    plateNumber: uniquePlate(),
    brand: 'Mitsubishi',
    model: 'L300',
    companyId: company.id,
    categoryId: category.id,
    initialPeriods,
  });
  const period = async (type: ComplianceType, documentFileId?: string) => ({
    type,
    referenceNumber: 'REF-1',
    startDate: '2026-06-01',
    endDate: '2027-05-31',
    documentFileId: documentFileId ?? (await uploadDocument(fleet, type)),
    ...(type === 'REGISTRATION' && {
      crDocumentFileId: await uploadDocument(fleet),
    }),
  });
  const created = await http()
    .post(api + '/vehicles')
    .set(fleet)
    .send(body([await period('REGISTRATION'), await period('INSURANCE')]))
    .expect(201);
  expect(dataOf(created.body)).toMatchObject({
    compliance: { overall: 'COMPLIANT' },
  });
  const failing = body([
    await period('REGISTRATION'),
    await period('INSURANCE', await uploadDocument(fleet, 'REGISTRATION')),
  ]);
  const mismatch = await http()
    .post(api + '/vehicles')
    .set(fleet)
    .send(failing)
    .expect(422);
  expect(errorOf(mismatch.body).code).toBe('FILE_CATEGORY_MISMATCH');
  expect(
    await prisma.vehicle.count({ where: { plateNumber: failing.plateNumber } }),
  ).toBe(0);
  for (const type of ['REGISTRATION', 'INSURANCE'] as const) {
    const initial = await period(type);
    for (const field of ['startDate', 'endDate'] as const) {
      const rejected = body([{ ...initial, [field]: '0000-01-01' }]);
      const invalidDate = await http()
        .post(api + '/vehicles')
        .set(fleet)
        .send(rejected)
        .expect(400);
      expect(errorOf(invalidDate.body).details).toContainEqual(
        expect.objectContaining({
          field: `initialPeriods.0.${field}`,
          message: 'Use a date from year 0001 through 9999.',
        }),
      );
      expect(
        await prisma.vehicle.count({
          where: { plateNumber: rejected.plateNumber },
        }),
      ).toBe(0);
      expect(
        await prisma.compliancePeriod.count({
          where: { documentFileId: initial.documentFileId },
        }),
      ).toBe(0);
    }
    const startDate = '0001-01-01';
    const endDate = '9999-12-31';
    await http()
      .post(api + '/vehicles')
      .set(fleet)
      .send(body([{ ...initial, startDate, endDate }]))
      .expect(201);
    await expect(
      prisma.compliancePeriod.findFirstOrThrow({
        where: { documentFileId: initial.documentFileId },
      }),
    ).resolves.toMatchObject({
      type,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
    });
  }
  await http()
    .post(api + '/vehicles')
    .set(fleet)
    .send(body([await period('REGISTRATION'), await period('REGISTRATION')]))
    .expect(400);
  const withTopLoad = await http()
    .post(api + '/vehicles')
    .set(fleet)
    .send({
      ...body([
        await period('REGISTRATION'),
        await period('INSURANCE'),
        await period('TOP_LOAD'),
      ]),
      hasTopLoad: true,
    })
    .expect(201);
  expect(dataOf(withTopLoad.body)).toMatchObject({
    compliance: { overall: 'COMPLIANT', topLoad: { status: 'ACTIVE' } },
  });
  const noTopLoad = body([await period('TOP_LOAD')]);
  const refused = await http()
    .post(api + '/vehicles')
    .set(fleet)
    .send(noTopLoad)
    .expect(422);
  expect(errorOf(refused.body).code).toBe('TOP_LOAD_NOT_APPLICABLE');
  expect(
    await prisma.vehicle.count({
      where: { plateNumber: noTopLoad.plateNumber },
    }),
  ).toBe(0);
});

it('tracks top load with one document while the vehicle has a top load (TC-46.1 to TC-46.4)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const brand = 'Brand ' + randomUUID();
  const vehicle = await createCompanyVehicle(prisma, {
    brand,
    hasTopLoad: true,
  });
  for (const type of ['REGISTRATION', 'INSURANCE'] as const)
    await addPeriod(
      fleet,
      vehicle,
      { type, startDate: '2026-01-01', endDate: '2027-06-30' },
      201,
    );
  expect(await complianceOf(fleet, vehicle)).toMatchObject({
    overall: 'MISSING',
    topLoad: { status: 'MISSING' },
  });

  const withCr = await addPeriod(
    fleet,
    vehicle,
    {
      type: 'TOP_LOAD',
      startDate: '2026-01-01',
      endDate: '2027-06-30',
      crDocumentFileId: await uploadDocument(fleet, 'TOP_LOAD'),
    },
    400,
  );
  expect(errorOf(withCr.body).details).toContainEqual({
    field: 'crDocumentFileId',
    message: 'Top load periods have one document.',
  });
  const created = await addPeriod(
    fleet,
    vehicle,
    { type: 'TOP_LOAD', startDate: '2026-01-01', endDate: '2027-06-30' },
    201,
  );
  const period = dataOf(created.body) as PeriodBody;
  expect(period).toMatchObject({ coverage: 'ACTIVE', crDocument: null });
  expect(await complianceOf(fleet, vehicle)).toMatchObject({
    overall: 'COMPLIANT',
    topLoad: { status: 'ACTIVE', endDate: '2027-06-30' },
  });
  await addPeriod(
    fleet,
    vehicle,
    { type: 'TOP_LOAD', startDate: '2026-06-01', endDate: '2026-12-31' },
    422,
  );

  await http()
    .patch(`${api}/compliance-periods/${period.id}`)
    .set(fleet)
    .send({ endDate: '2026-12-15' })
    .expect(200);
  expect(await complianceOf(fleet, vehicle)).toMatchObject({
    overall: 'EXPIRING_SOON',
    topLoad: { status: 'EXPIRING_SOON' },
  });
  const viewer = await sessionFor('VIEWER');
  const expiring = await http()
    .get(api + '/compliance')
    .set(viewer)
    .query({ q: brand, type: 'TOP_LOAD', status: 'EXPIRING_SOON' })
    .expect(200);
  expect(dataOf(expiring.body)).toMatchObject([
    { vehicle: { id: vehicle.id } },
  ]);
  await http()
    .get(`${api}/files/${period.document.id}`)
    .set(viewer)
    .expect(200);
  const driver = await http()
    .get(`${api}/files/${period.document.id}`)
    .set(await sessionFor('DRIVER'));
  expect([403, 404]).toContain(driver.status);

  await prisma.vehicle.update({
    where: { id: vehicle.id },
    data: { hasTopLoad: false },
  });
  expect(await complianceOf(fleet, vehicle)).toMatchObject({
    overall: 'COMPLIANT',
    topLoad: { status: 'NOT_APPLICABLE', endDate: null },
  });
  const notApplicable = await http()
    .get(api + '/compliance')
    .set(viewer)
    .query({ q: brand, type: 'TOP_LOAD', status: 'NOT_APPLICABLE' })
    .expect(200);
  expect(dataOf(notApplicable.body)).toMatchObject([
    { vehicle: { id: vehicle.id } },
  ]);
  const refused = await addPeriod(
    fleet,
    vehicle,
    { type: 'TOP_LOAD', startDate: '2027-07-01', endDate: '2028-06-30' },
    422,
  );
  expect(errorOf(refused.body).code).toBe('TOP_LOAD_NOT_APPLICABLE');
  const kept = await http()
    .get(`${api}/vehicles/${vehicle.id}/compliance-periods`)
    .set(viewer)
    .query({ type: 'TOP_LOAD' })
    .expect(200);
  expect(dataOf(kept.body)).toMatchObject([{ id: period.id }]);

  const setTopLoad = (hasTopLoad: boolean) =>
    prisma.vehicle.update({ where: { id: vehicle.id }, data: { hasTopLoad } });
  await setTopLoad(true);
  expect(await complianceOf(fleet, vehicle)).toMatchObject({
    overall: 'EXPIRING_SOON',
    topLoad: { status: 'EXPIRING_SOON', endDate: '2026-12-15' },
  });
  await setTopLoad(false);
  await http()
    .patch(`${api}/compliance-periods/${period.id}`)
    .set(fleet)
    .send({ referenceNumber: 'TL-CORRECTED' })
    .expect(200);
  await http()
    .post(`${api}/compliance-periods/${period.id}/void`)
    .set(fleet)
    .send({ reason: 'Entered by mistake' })
    .expect(200);
});

it('refuses periods on Personal or Disposed vehicles', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const department = await createLookupValue(prisma);
  const personal = await prisma.vehicle.create({
    data: {
      ownership: 'PERSONAL',
      plateNumber: 'P',
      plateKey: uniquePlate(),
      brand: 'B',
      model: 'M',
      ownerFirstName: 'A',
      ownerLastName: 'B',
      ownerDepartmentId: department.id,
    },
  });
  const notCompany = await addPeriod(
    fleet,
    personal,
    {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    },
    422,
  );
  expect(errorOf(notCompany.body).code).toBe('VEHICLE_NOT_COMPANY');
  const disposed = await createCompanyVehicle(prisma, {
    manualStatus: 'DISPOSED',
    manualStatusReason: 'Sold',
  });
  const refused = await addPeriod(
    fleet,
    disposed,
    {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    },
    422,
  );
  expect(errorOf(refused.body).code).toBe('VEHICLE_DISPOSED');
});

it('applies the access matrix to compliance routes', async () => {
  const vehicle = await createCompanyVehicle(prisma);
  const viewer = await sessionFor('VIEWER');
  await http()
    .get(`${api}/vehicles/${vehicle.id}/compliance-periods`)
    .set(viewer)
    .expect(200);
  await http()
    .post(`${api}/vehicles/${vehicle.id}/compliance-periods`)
    .set(viewer)
    .send({
      type: 'REGISTRATION',
      referenceNumber: 'R',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      documentFileId: randomUUID(),
    })
    .expect(403);
  const maintenance = await sessionFor('MAINTENANCE_OFFICER');
  await http()
    .get(api + '/compliance')
    .set(maintenance)
    .expect(200);
  await http()
    .post(`${api}/compliance-periods/${randomUUID()}/void`)
    .set(maintenance)
    .send({ reason: 'x' })
    .expect(403);
  await http()
    .get(api + '/compliance')
    .set(await sessionFor('DRIVER'))
    .expect(403);
  const fleet = await sessionFor('FLEET_OFFICER');
  await http()
    .patch(`${api}/compliance-periods/${randomUUID()}`)
    .set(fleet)
    .send({ referenceNumber: 'X' })
    .expect(404);
  await http()
    .get(`${api}/vehicles/${randomUUID()}/compliance-periods`)
    .set(fleet)
    .expect(404);
});

it('the exclusion constraint rejects overlapping active periods; voided ones do not block (TC-DB-01)', async () => {
  const fleet = await sessionFor('FLEET_OFFICER');
  const vehicle = await createCompanyVehicle(prisma);
  const created = await addPeriod(
    fleet,
    vehicle,
    {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    },
    201,
  );
  const period = dataOf(created.body) as PeriodBody;
  const row = await prisma.compliancePeriod.findUniqueOrThrow({
    where: { id: period.id },
  });
  const copy = {
    vehicleId: row.vehicleId,
    type: row.type,
    referenceNumber: 'DB',
    documentFileId: row.documentFileId,
    startDate: new Date('2026-06-01T00:00:00.000Z'),
    endDate: new Date('2027-05-31T00:00:00.000Z'),
  };
  await expect(prisma.compliancePeriod.create({ data: copy })).rejects.toThrow(
    /compliance_periods_no_overlap/,
  );
  await expect(
    prisma.compliancePeriod.create({
      data: {
        ...copy,
        status: 'VOIDED',
        voidReason: 'x',
        voidedAt: new Date(),
        voidedById: row.voidedById ?? (await createUser(prisma)).id,
      },
    }),
  ).resolves.toMatchObject({ status: 'VOIDED' });
});
