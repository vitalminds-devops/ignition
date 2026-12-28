import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { REHEARSAL_TABLE_LOCK } from '../scripts/migration/rehearsal.js';
import { createChecklist } from './factories/checklist.factory.js';
import { createDriver } from './factories/driver.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import {
  createCompanyVehicle,
  uniquePlate,
} from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { http, pinClock, prisma, sessionFor } from './stock-api-harness.js';

const orders = '/api/v1/job-orders';
const movements = '/api/v1/stock-movements';

it('uses stored dates for partial PATCH and accepts clearing an editable date', async () => {
  pinClock(new Date('2026-11-29T16:00:00.000Z'));
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const created = await http()
    .post(orders)
    .set(session)
    .send({
      serviceType: 'REPAIR',
      vehicleId: vehicle.id,
      dateRequested: '2026-11-29',
      complaint: 'Dates',
    })
    .expect(201);
  const { id } = dataOf(created.body) as { id: string };
  const patch = (json: object) =>
    http().patch(`${orders}/${id}`).set(session).send(json);
  await patch({ dateStarted: '2026-11-30' }).expect(200);
  const tooEarly = await patch({ dateCompleted: '2026-11-29' }).expect(400);
  expect(errorOf(tooEarly.body).details).toMatchObject([
    { field: 'dateCompleted' },
  ]);
  const future = await patch({ dateStarted: '2026-12-01' }).expect(400);
  expect(errorOf(future.body).details).toMatchObject([
    { field: 'dateStarted' },
  ]);
  await prisma.jobOrder.update({
    where: { id },
    data: { dateStarted: new Date('2026-12-01') },
  });
  await patch({
    remarks: 'Existing dates can be corrected separately.',
  }).expect(200);
  const cleared = await patch({ dateStarted: null }).expect(200);
  expect(dataOf(cleared.body)).toMatchObject({ dateStarted: null });
  await patch({ dateCompleted: '2026-11-30' }).expect(200);
  await patch({ dateStarted: '2026-11-30' }).expect(200);

  const before = () => prisma.jobOrder.findUniqueOrThrow({ where: { id } });
  const saved = await before();
  for (const field of ['dateStarted', 'dateCompleted'] as const) {
    for (const date of ['0000-01-01', '1999-12-31', '9999-12-31']) {
      const refused = await patch({ [field]: date }).expect(400);
      expect(errorOf(refused.body).details).toContainEqual(
        expect.objectContaining({ field }),
      );
      await expect(before()).resolves.toEqual(saved);
    }
  }
  await patch({ dateStarted: '2000-01-01' }).expect(200);
  const earliest = await patch({ dateCompleted: '2000-01-01' }).expect(200);
  expect(dataOf(earliest.body)).toMatchObject({
    dateStarted: '2000-01-01',
    dateCompleted: '2000-01-01',
  });
});

it('limits a new or changed date requested to 2000 through Manila today (TC-BR-43)', async () => {
  pinClock(new Date('2026-11-29T16:00:00.000Z'));
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const create = (dateRequested: string) =>
    http().post(orders).set(session).send({
      serviceType: 'REPAIR',
      vehicleId: vehicle.id,
      dateRequested,
      complaint: 'Dates',
    });
  const { id } = dataOf((await create('2026-11-30').expect(201)).body) as {
    id: string;
  };
  const patch = (json: object) =>
    http().patch(`${orders}/${id}`).set(session).send(json);
  for (const dateRequested of ['1999-12-31', '2026-12-01']) {
    for (const request of [create(dateRequested), patch({ dateRequested })]) {
      const response = await request.expect(400);
      expect(errorOf(response.body).details).toMatchObject([
        { field: 'dateRequested' },
      ]);
    }
  }
  await prisma.jobOrder.update({
    where: { id },
    data: { dateRequested: new Date('2099-01-01') },
  });
  await patch({ dateRequested: '2099-01-01', remarks: 'Old record' }).expect(
    200,
  );
});

it('refuses personal and disposed vehicles and unavailable references', async () => {
  const [session, disposed, department, company] = await Promise.all([
    sessionFor(),
    createCompanyVehicle(prisma, {
      manualStatus: 'DISPOSED',
      manualStatusReason: 'Test disposition',
    }),
    createLookupValue(prisma, { type: 'DEPARTMENT' }),
    createCompanyVehicle(prisma),
  ]);
  const plateNumber = uniquePlate();
  const personal = await prisma.vehicle.create({
    data: {
      ownership: 'PERSONAL',
      plateNumber,
      plateKey: plateNumber.replaceAll(' ', ''),
      brand: 'Test',
      model: 'Car',
      ownerFirstName: 'Test',
      ownerLastName: 'Owner',
      ownerDepartmentId: department.id,
    },
  });
  const input = {
    serviceType: 'REPAIR',
    complaint: 'Ineligible vehicle',
    dateRequested: '2009-01-01',
  };
  const create = (vehicleId: string, refs = {}) =>
    http()
      .post(orders)
      .set(session)
      .send({ vehicleId, ...input, ...refs })
      .expect(422);
  expect(errorOf((await create(personal.id)).body).code).toBe(
    'VEHICLE_NOT_COMPANY',
  );
  expect(errorOf((await create(disposed.id)).body).code).toBe(
    'VEHICLE_DISPOSED',
  );
  expect(
    errorOf((await create(company.id, { driverId: randomUUID() })).body).code,
  ).toBe('INACTIVE_REFERENCE');
  expect(
    errorOf((await create(company.id, { mechanicId: randomUUID() })).body).code,
  ).toBe('INACTIVE_REFERENCE');
  expect(await prisma.documentCounter.count({ where: { year: 2009 } })).toBe(0);
});

it('creates twenty concurrent consecutive draft orders and restarts numbering each year', async () => {
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const body = {
    serviceType: 'REPAIR',
    vehicleId: vehicle.id,
    dateRequested: '2000-01-01',
    complaint: 'Test complaint',
  };
  const create = (dateRequested: string) =>
    http()
      .post(orders)
      .set(session)
      .send({ ...body, dateRequested })
      .expect(201);
  const responses = await Promise.all(
    Array.from({ length: 20 }, () => create(body.dateRequested)),
  );
  const numbers = responses
    .map((response) => {
      const data = dataOf(response.body) as { number: string };
      expect(data).toMatchObject({
        status: 'DRAFT',
        allowedActions: [
          'update',
          'changeNumber',
          'submit',
          'cancel',
          'attachReceipt',
        ],
      });
      return data.number;
    })
    .sort();
  expect(numbers).toEqual(
    Array.from(
      { length: 20 },
      (_, index) => 'JO-2000-' + String(index + 1).padStart(4, '0'),
    ),
  );
  const nextYear = await create('2001-01-01');
  expect(dataOf(nextYear.body)).toMatchObject({ number: 'JO-2001-0001' });
});

// Sign-in is rate limited per IP (20 per 15 minutes), so the numbering tests share one session.
let numberingSession: ReturnType<typeof sessionFor> | undefined;
const numberingOfficer = () => (numberingSession ??= sessionFor());

async function numberedCreate() {
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    numberingOfficer(),
  ]);
  return (year: number, numberSeq?: unknown, status = 201) =>
    http()
      .post(orders)
      .set(session)
      .send({
        serviceType: 'REPAIR',
        vehicleId: vehicle.id,
        dateRequested: `${String(year)}-03-01`,
        complaint: 'Paper job order',
        // Big jumps are confirmed here; the jump warning has its own test.
        ...(numberSeq === undefined
          ? {}
          : { numberSeq, confirmWarnings: ['JO_NUMBER_JUMP'] }),
      })
      .expect(status);
}

it('replays a repeated Idempotency-Key and saves one job order (AC-17.7, TC-IDEM-01)', async () => {
  const [session, vehicle] = await Promise.all([
    sessionFor(),
    createCompanyVehicle(prisma),
  ]);
  const key = randomUUID();
  const create = () =>
    http()
      .post(orders)
      .set(session)
      .set('Idempotency-Key', key)
      .send({
        serviceType: 'REPAIR',
        vehicleId: vehicle.id,
        dateRequested: '2026-11-20',
        complaint: 'Sent twice',
      })
      .expect(201);
  const first = await create();
  const again = await create();
  expect(again.body).toEqual(first.body);
  await expect(
    prisma.jobOrder.count({ where: { vehicleId: vehicle.id } }),
  ).resolves.toBe(1);
});

const numberOf = (response: { body: unknown }) =>
  (dataOf(response.body) as { number: string }).number;

it('numbers a job order from an entered sequence and continues automatic numbers after it (AC-17.4, AC-17.6)', async () => {
  const create = await numberedCreate();
  expect(numberOf(await create(2011, 137))).toBe('JO-2011-0137');
  expect(numberOf(await create(2011))).toBe('JO-2011-0138');
  expect(numberOf(await create(2011, 3))).toBe('JO-2011-0003');
  expect(numberOf(await create(2011))).toBe('JO-2011-0139');
});

it('refuses a sequence already used that year without consuming a number', async () => {
  const create = await numberedCreate();
  await create(2012, 50);
  const duplicate = await create(2012, 50, 409);
  expect(errorOf(duplicate.body)).toMatchObject({
    code: 'CONFLICT',
    details: [
      { field: 'numberSeq', message: 'This JO number is already in use.' },
    ],
  });
  expect(numberOf(await create(2012))).toBe('JO-2012-0051');
});

it('refuses a duplicate number on change and keeps the old one', async () => {
  const [create, session] = await Promise.all([
    numberedCreate(),
    numberingOfficer(),
  ]);
  await create(2013, 10);
  const { id } = dataOf((await create(2013, 11)).body) as { id: string };
  const duplicate = await http()
    .post(`${orders}/${id}/number`)
    .set(session)
    .send({ numberSeq: 10 })
    .expect(409);
  expect(errorOf(duplicate.body)).toMatchObject({
    code: 'CONFLICT',
    details: [
      { field: 'numberSeq', message: 'This JO number is already in use.' },
    ],
  });
  const kept = await http().get(`${orders}/${id}`).set(session).expect(200);
  expect(numberOf(kept)).toBe('JO-2013-0011');
});

it('changes the number for the year of the current date requested (AC-17.5, AC-17.6)', async () => {
  const [create, session] = await Promise.all([
    numberedCreate(),
    numberingOfficer(),
  ]);
  const { id } = dataOf((await create(2011)).body) as { id: string };
  await http()
    .patch(`${orders}/${id}`)
    .set(session)
    .send({ dateRequested: '2014-01-01' })
    .expect(200);
  const changed = await http()
    .post(`${orders}/${id}/number`)
    .set(session)
    .send({ numberSeq: 7 })
    .expect(200);
  expect(numberOf(changed)).toBe('JO-2014-0007');
  expect(numberOf(await create(2014))).toBe('JO-2014-0008');
});

it('asks to confirm a JO number far after the last one, on create and change', async () => {
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    numberingOfficer(),
  ]);
  const body = {
    serviceType: 'REPAIR',
    vehicleId: vehicle.id,
    dateRequested: '2015-03-01',
    complaint: 'Paper job order',
  };
  const warned = await http()
    .post(orders)
    .set(session)
    .send({ ...body, numberSeq: 101 })
    .expect(422);
  expect(errorOf(warned.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [{ code: 'JO_NUMBER_JUMP', field: 'numberSeq' }],
  });
  await http()
    .post(orders)
    .set(session)
    .send({ ...body, numberSeq: 100 })
    .expect(201);
  const created = await http().post(orders).set(session).send(body).expect(201);
  const path = `${orders}/${(dataOf(created.body) as { id: string }).id}`;
  await http()
    .post(path + '/number')
    .set(session)
    .send({ numberSeq: 202 })
    .expect(422);
  const changed = await http()
    .post(path + '/number')
    .set(session)
    .send({ numberSeq: 202, confirmWarnings: ['JO_NUMBER_JUMP'] })
    .expect(200);
  expect(numberOf(changed)).toBe('JO-2015-0202');
});

it('refuses an automatic number past JO-YYYY-9999', async () => {
  const create = await numberedCreate();
  await create(2016, 9999);
  const refused = await create(2016, undefined, 422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'JO_NUMBER_LIMIT',
    details: [{ field: 'numberSeq' }],
  });
  expect(numberOf(await create(2016, 1))).toBe('JO-2016-0001');
});

it('rejects an invalid sequence', async () => {
  const create = await numberedCreate();
  for (const numberSeq of [0, 10000, '12', 1.5])
    await create(2012, numberSeq, 400);
});

it('lets a job-order create finish after the rehearsal lock and preserves the counter floor', async () => {
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const year = 2017;
  await prisma.documentCounter.create({
    data: { type: 'JOB_ORDER', year, lastValue: 10 },
  });

  const runtimeUrl = new URL(process.env.DATABASE_URL ?? '');
  const schema = runtimeUrl.searchParams.get('schema');
  if (!schema || !/^suite_[a-f0-9]{32}$/.test(schema))
    throw new Error('Expected the isolated E2E database schema.');
  const ownerUrl = process.env.TEST_MIGRATION_DATABASE_URL;
  if (!ownerUrl) throw new Error('The migration test database URL is missing.');
  const owner = new Client({ connectionString: ownerUrl });
  await owner.connect();

  let transactionOpen = false;
  try {
    await owner.query(`SET search_path TO "${schema}", pg_catalog`);
    await owner.query('BEGIN');
    transactionOpen = true;
    await owner.query(REHEARSAL_TABLE_LOCK.sql);
    const lockResult = await owner.query<{ held: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE relation = to_regclass($1) AND mode = 'ShareRowExclusiveLock' AND granted) AS held",
      [`${schema}.document_counters`],
    );
    expect(lockResult.rows[0]?.held).toBe(true);

    const pendingCreate = Promise.resolve(
      http()
        .post(orders)
        .set(session)
        .send({
          serviceType: 'REPAIR',
          vehicleId: vehicle.id,
          dateRequested: `${String(year)}-01-01`,
          complaint: 'Counter lock regression',
        })
        .expect(201),
    );
    let waitingForCounter = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      const result = await owner.query<{ waiting: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM pg_locks WHERE relation = to_regclass($1) AND NOT granted) AS waiting',
        [`${schema}.document_counters`],
      );
      if (result.rows[0]?.waiting) {
        waitingForCounter = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    await owner.query('COMMIT');
    transactionOpen = false;
    const response = await pendingCreate;
    expect(waitingForCounter).toBe(true);
    expect(dataOf(response.body)).toMatchObject({
      number: `JO-${String(year)}-0011`,
    });
  } finally {
    if (transactionOpen) await owner.query('ROLLBACK');
    await owner.end();
  }
});

it('validates the four routes and enforces office authorization', async () => {
  const record = orders + '/' + randomUUID();
  const operations = [
    () => http().get(orders),
    () => http().post(orders).send({}),
    () => http().get(record),
    () => http().patch(record).send({}),
  ];
  const [fleet, viewer, admin] = await Promise.all([
    sessionFor('FLEET_OFFICER'),
    sessionFor('VIEWER'),
    sessionFor('ADMIN'),
  ]);
  for (const [index, operation] of operations.entries()) {
    await operation().expect(401);
    await operation().set(fleet).expect(403);
    await operation().set(viewer).expect([200, 403, 404, 403][index]);
  }
  await http().post(orders).set(admin).send({}).expect(400);
  await http()
    .get(orders + '/bad-id')
    .set(admin)
    .expect(400);
  await http()
    .patch(record)
    .set(admin)
    .send({ complaint: 'Unknown' })
    .expect(404);
  await http().get(orders).set(admin).query({ status: 'UNKNOWN' }).expect(400);
  const renumber = () => http().post(record + '/number');
  await renumber().send({ numberSeq: 1 }).expect(401);
  await renumber().set(fleet).send({ numberSeq: 1 }).expect(403);
  await renumber().set(viewer).send({ numberSeq: 1 }).expect(403);
  await renumber().set(admin).send({}).expect(400);
  await renumber().set(admin).send({ numberSeq: 1 }).expect(404);
});

it('requires odometer confirmation without consuming a number and preserves the allocated number on edit', async () => {
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const input = {
    vehicleId: vehicle.id,
    serviceType: 'REPAIR',
    complaint: 'Test odometer',
    dateRequested: '2004-01-02',
  };
  const baseline = await http()
    .post(orders)
    .set(session)
    .send({ ...input, odometer: '15000.0' })
    .expect(201);
  expect(dataOf(baseline.body)).toMatchObject({ number: 'JO-2004-0001' });
  const refused = await http()
    .post(orders)
    .set(session)
    .send({ ...input, odometer: '14999.0' })
    .expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [{ field: 'odometer', code: 'ODOMETER_BELOW_LATEST' }],
  });
  const confirmed = await http()
    .post(orders)
    .set(session)
    .send({
      ...input,
      odometer: '14999.0',
      confirmWarnings: ['ODOMETER_BELOW_LATEST'],
    })
    .expect(201);
  const { id } = dataOf(confirmed.body) as { id: string };
  expect(dataOf(confirmed.body)).toMatchObject({ number: 'JO-2004-0002' });
  const edit = await http()
    .patch(orders + '/' + id)
    .set(session)
    .send({ dateRequested: '2005-01-01' })
    .expect(200);
  expect(dataOf(edit.body)).toMatchObject({
    number: 'JO-2004-0002',
    dateRequested: '2005-01-01',
  });
  await http()
    .patch(orders + '/' + id)
    .set(session)
    .send({ number: 'JO-2005-9999' })
    .expect(400);
  await http()
    .post(orders)
    .set(session)
    .send({ ...input, sourceChecklistId: randomUUID() })
    .expect(400);
  await http()
    .post(orders)
    .set(session)
    .send({ ...input, vehicleId: randomUUID() })
    .expect(422);
  const event = await prisma.jobOrderEvent.findFirstOrThrow({
    where: { jobOrderId: id },
  });
  expect(event).toMatchObject({
    action: 'CREATE',
    fromStatus: null,
    toStatus: 'DRAFT',
  });
  const audits = await prisma.auditLog.findMany({
    where: { entityType: 'JobOrder', entityId: id },
  });
  expect(audits.map(({ action }) => action).sort()).toEqual([
    'job_order.created',
    'job_order.updated',
  ]);
});

it('uses the stock part snapshot on creation and preserves it when the part later changes', async () => {
  const [vehicle, session, part] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
    prisma.sparePart.create({
      data: {
        name: 'Test oil',
        condition: 'NEW',
        unit: 'LITER',
        source: 'PURCHASED',
        lastUnitPrice: '4.00',
      },
    }),
  ]);
  const input = {
    vehicleId: vehicle.id,
    serviceType: 'REPAIR',
    complaint: 'Test snapshots',
    dateRequested: '2006-01-01',
  };
  const material = {
    sparePartId: part.id,
    description: 'Client value',
    unit: 'set',
    unitPrice: '8.00',
    quantity: '2.00',
  };
  const created = await http()
    .post(orders)
    .set(session)
    .send({ ...input, materials: [material] })
    .expect(201);
  const { id } = dataOf(created.body) as { id: string };
  expect(dataOf(created.body)).toMatchObject({
    materials: [
      {
        description: 'Test oil',
        unit: 'Liter',
        unitPrice: { amount: '4.00' },
        sparePart: { id: part.id },
      },
    ],
    totalCost: { amount: '8.00' },
  });
  await prisma.sparePart.update({
    where: { id: part.id },
    data: { name: 'Updated oil', lastUnitPrice: '10.00', isActive: false },
  });
  const saved = await http()
    .patch(orders + '/' + id)
    .set(session)
    .send({ materials: [{ ...material, quantity: '3.00' }] })
    .expect(200);
  expect(dataOf(saved.body)).toMatchObject({
    materials: [{ description: 'Test oil', unitPrice: { amount: '4.00' } }],
    totalCost: { amount: '12.00' },
  });
  await http()
    .patch(orders + '/' + id)
    .set(session)
    .send({
      complaint: 'Should roll back',
      materials: [material, { ...material, sparePartId: randomUUID() }],
    })
    .expect(422);
  const detail = await http()
    .get(orders + '/' + id)
    .set(session)
    .expect(200);
  expect(dataOf(detail.body)).toEqual(dataOf(saved.body));

  await prisma.sparePart.update({
    where: { id: part.id },
    data: { isActive: true, lastUnitPrice: '10.07' },
  });
  const orderPath = orders + '/' + id;
  const lines = [material, { ...material, quantity: '0.33' }];
  await http()
    .patch(orderPath)
    .set(session)
    .send({ materials: lines })
    .expect(200);
  await prisma.sparePart.update({
    where: { id: part.id },
    data: { lastUnitPrice: '13.05' },
  });
  const repeated = await http()
    .patch(orderPath)
    .set(session)
    .send({
      materials: [
        ...lines,
        { ...material, quantity: '0.5' },
        {
          description: 'Unlinked',
          unit: 'set',
          quantity: '1.00',
          unitPrice: '0.01',
        },
      ],
    })
    .expect(200);
  expect(dataOf(repeated.body)).toMatchObject({
    materials: ['4.00', '10.07', '13.05', '0.01'].map((amount) => ({
      unitPrice: { amount },
    })),
    materialsCost: { amount: '17.86' },
    totalCost: { amount: '17.86' },
  });
});

it('prices a new linked line using the current part price when a draft is stale', async () => {
  const [vehicle, session, part] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
    prisma.sparePart.create({
      data: {
        name: 'Price changes during editing',
        condition: 'NEW',
        unit: 'LITER',
        source: 'PURCHASED',
        lastUnitPrice: '5000000000000000.00',
      },
    }),
  ]);
  const input = {
    vehicleId: vehicle.id,
    serviceType: 'REPAIR',
    complaint: 'Stale material price',
    dateRequested: '2006-01-01',
  };
  const line = {
    sparePartId: part.id,
    description: part.name,
    unit: 'Liter',
    quantity: '2.00',
  };
  const create = (unitPrice: string) =>
    http()
      .post(orders)
      .set(session)
      .send({
        ...input,
        materials: [{ ...line, unitPrice }],
      });
  await prisma.sparePart.update({
    where: { id: part.id },
    data: { lastUnitPrice: '3.45' },
  });
  const saved = await create('5000000000000000.00').expect(201);
  expect(dataOf(saved.body)).toMatchObject({
    materials: [{ unitPrice: { amount: '3.45' } }],
    totalCost: { amount: '6.90' },
  });

  await prisma.sparePart.update({
    where: { id: part.id },
    data: { lastUnitPrice: '5000000000000000.00' },
  });
  const matchingOrders = () =>
    prisma.jobOrder.count({ where: { vehicleId: vehicle.id } });
  const before = await matchingOrders();
  const refused = await create('3.45').expect(400);
  expect(errorOf(refused.body).details).toContainEqual(
    expect.objectContaining({ field: 'materials' }),
  );
  await expect(matchingOrders()).resolves.toBe(before);
});

it('filters the approval queue by eligibility and excludes the current approver’s submission', async () => {
  const [vehicle, session, approver] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
    sessionFor('FLEET_OFFICER', true),
  ]);
  const me = await http().get('/api/v1/auth/me').set(approver).expect(200);
  const { user } = dataOf(me.body) as { user: { id: string } };
  const input = {
    vehicleId: vehicle.id,
    serviceType: 'REPAIR',
    complaint: 'Approval fixture',
    dateRequested: '2007-01-01',
    otherCost: '150.00',
  };
  const create = () => http().post(orders).set(session).send(input).expect(201);
  const [a, b] = await Promise.all([create(), create()]);
  const first = dataOf(a.body) as { id: string };
  const second = dataOf(b.body) as { id: string };
  await prisma.jobOrder.update({
    where: { id: first.id },
    data: { status: 'FOR_APPROVAL', submittedById: user.id },
  });
  await prisma.jobOrder.update({
    where: { id: second.id },
    data: {
      status: 'FOR_APPROVAL',
      submittedById: (
        await prisma.jobOrder.findUniqueOrThrow({ where: { id: second.id } })
      ).createdById,
    },
  });
  const filters = {
    awaitingMyApproval: true,
    vehicleId: vehicle.id,
    q: 'approval',
    from: input.dateRequested,
    to: input.dateRequested,
    sort: 'totalCost:desc',
  };
  const result = await http()
    .get(orders)
    .set(approver)
    .query(filters)
    .expect(200);
  expect(dataOf(result.body)).toMatchObject([
    { id: second.id, totalCost: { amount: '150.00' } },
  ]);
  for (const page of [2, 10_000, 21_474_838, Number.MAX_SAFE_INTEGER]) {
    const result = await http()
      .get(orders)
      .set(approver)
      .query({ ...filters, page, pageSize: 100 })
      .expect(200);
    expect(result.body).toEqual({
      data: [],
      meta: { page, pageSize: 100, totalItems: 1, totalPages: 1 },
    });
  }
  const invalid = await http()
    .get(orders)
    .set(approver)
    .query({ ...filters, page: '9007199254740992' })
    .expect(400);
  expect(errorOf(invalid.body).code).toBe('VALIDATION_FAILED');
  const filtered = await http()
    .get(orders)
    .set(session)
    .query(filters)
    .expect(200);
  expect(dataOf(filtered.body)).toEqual([]);
});

it('links stock only to open job orders on the same vehicle', async () => {
  const [vehicle, different, session, part] = await Promise.all([
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
    sessionFor(),
    prisma.sparePart.create({
      data: {
        name: 'Test stock',
        condition: 'NEW',
        unit: 'LITER',
        source: 'PURCHASED',
      },
    }),
  ]);
  const date = '2008-01-01';
  const order = await http()
    .post(orders)
    .set(session)
    .send({
      vehicleId: vehicle.id,
      serviceType: 'REPAIR',
      complaint: 'Parts fixture',
      dateRequested: date,
    })
    .expect(201);
  const { id: jobOrderId, number } = dataOf(order.body) as {
    id: string;
    number: string;
  };
  const post = (input: object) =>
    http()
      .post(movements)
      .set(session)
      .send({ sparePartId: part.id, movementDate: date, ...input });
  await post({ type: 'RECEIVED', quantity: '3.00', unitPrice: '5.00' }).expect(
    201,
  );
  await post({
    type: 'ISSUED',
    quantity: '1.00',
    vehicleId: different.id,
    jobOrderId,
  }).expect(422);
  const issued = await post({
    type: 'ISSUED',
    quantity: '1.00',
    vehicleId: vehicle.id,
    jobOrderId,
  }).expect(201);
  expect(dataOf(issued.body)).toMatchObject({
    jobOrder: { id: jobOrderId, number },
  });
  await prisma.jobOrder.update({
    where: { id: jobOrderId },
    data: { status: 'COMPLETED' },
  });
  await post({
    type: 'ISSUED',
    quantity: '1.00',
    vehicleId: vehicle.id,
    jobOrderId,
  }).expect(422);
  await http()
    .patch(orders + '/' + jobOrderId)
    .set(session)
    .send({ complaint: 'Locked' })
    .expect(422);
  const ledger = await http()
    .get(movements)
    .set(session)
    .query({ jobOrderId })
    .expect(200);
  expect(dataOf(ledger.body)).toEqual([dataOf(issued.body)]);
});

it('computes material totals and keeps existing lines if replacement validation fails', async () => {
  const [vehicle, session] = await Promise.all([
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const material = {
    description: 'Oil',
    quantity: '1.25',
    unit: 'L',
    unitPrice: '5.55',
  };
  const response = await http()
    .post(orders)
    .set(session)
    .send({
      serviceType: 'MAINTENANCE',
      vehicleId: vehicle.id,
      dateRequested: '2000-02-01',
      complaint: 'Test service',
      materials: [material],
      otherCost: '2.00',
    })
    .expect(201);
  const { id } = dataOf(response.body) as { id: string };
  expect(dataOf(response.body)).toMatchObject({
    materials: [
      { description: 'Oil', lineTotal: { amount: '6.94', currency: 'PHP' } },
    ],
    materialsCost: { amount: '6.94', currency: 'PHP' },
    totalCost: { amount: '8.94', currency: 'PHP' },
  });
  await http()
    .patch(orders + '/' + id)
    .set(session)
    .send({ materials: [{ ...material, quantity: '0.00' }] })
    .expect(400);
  const saved = await http()
    .get(orders + '/' + id)
    .set(session)
    .expect(200);
  expect(dataOf(saved.body)).toEqual(dataOf(response.body));
});

it('creates a Draft job order linked to a flagged checklist (TC-29.2)', async () => {
  const [session, vehicle, other, driver, filer] = await Promise.all([
    sessionFor(),
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
    createDriver(prisma),
    createUser(prisma, { role: 'MAINTENANCE_OFFICER' }),
  ]);
  const checklist = await createChecklist(
    prisma,
    { driverId: driver.id, createdById: filer.id },
    { vehicleId: vehicle.id, brakes: 'BAD', hasIssues: true },
  );
  const body = {
    serviceType: 'REPAIR',
    vehicleId: vehicle.id,
    driverId: driver.id,
    odometer: '1000.0',
    dateRequested: '2008-01-01',
    complaint: 'From trip checklist: Brakes: Bad',
    sourceChecklistId: checklist.id,
  };
  const created = await http().post(orders).set(session).send(body).expect(201);
  const order = dataOf(created.body) as { id: string };
  expect(order).toMatchObject({
    status: 'DRAFT',
    sourceChecklistId: checklist.id,
    vehicle: { id: vehicle.id },
    driver: { id: driver.id },
    complaint: 'From trip checklist: Brakes: Bad',
  });
  const linked = await http()
    .get('/api/v1/checklists/' + checklist.id)
    .set(session)
    .expect(200);
  expect(dataOf(linked.body)).toMatchObject({ jobOrderIds: [order.id] });

  const elsewhere = await http()
    .post(orders)
    .set(session)
    .send({ ...body, vehicleId: other.id })
    .expect(400);
  expect(errorOf(elsewhere.body).details).toEqual([
    { field: 'vehicleId', message: 'The checklist is for another vehicle.' },
  ]);
  const unknown = await http()
    .post(orders)
    .set(session)
    .send({ ...body, sourceChecklistId: randomUUID() })
    .expect(400);
  expect(errorOf(unknown.body).details).toEqual([
    {
      field: 'sourceChecklistId',
      message: 'Choose a trip checklist you can open.',
    },
  ]);
});
