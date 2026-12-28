import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { Prisma } from '#src/generated/prisma/client.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import {
  createCompanyVehicle,
  uniquePlate,
} from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import {
  http,
  pinClock,
  prisma,
  sessionFor,
  sparePartsService,
} from './stock-api-harness.js';

const parts = '/api/v1/spare-parts';
const movements = '/api/v1/stock-movements';
const movementDate = '2026-11-30';

function partFixture() {
  return prisma.sparePart.create({
    data: {
      name: randomUUID(),
      unit: 'LITER',
      source: 'PURCHASED',
      condition: 'NEW',
    },
  });
}

it('receives fractional stock, replays the receipt once, and exposes the ledger', async () => {
  const session = await sessionFor();
  const create = await http()
    .post(parts)
    .set(session)
    .send({
      name: randomUUID(),
      unit: 'LITER',
      source: 'PURCHASED',
      condition: 'NEW',
      minimumStock: '1.25',
    })
    .expect(201);
  const { id } = dataOf(create.body) as { id: string };
  const body = {
    type: 'RECEIVED',
    sparePartId: id,
    quantity: '1.25',
    unitPrice: '18.50',
    movementDate: '2026-11-30',
  };
  const headers = { ...session, 'Idempotency-Key': randomUUID() };
  const receipt = await http()
    .post(movements)
    .set(headers)
    .send(body)
    .expect(201);
  const replay = await http()
    .post(movements)
    .set(headers)
    .send(body)
    .expect(201);
  expect(dataOf(replay.body)).toEqual(dataOf(receipt.body));
  expect(dataOf(receipt.body)).toMatchObject({
    type: 'RECEIVED',
    quantityChange: '1.25',
    stockAfter: '1.25',
    unitPrice: { amount: '18.50', currency: 'PHP' },
    jobOrder: null,
  });
  const ledger = await http()
    .get(movements)
    .set(session)
    .query({ sparePartId: id })
    .expect(200);
  expect(dataOf(ledger.body)).toEqual([dataOf(receipt.body)]);
  const part = await http()
    .get(parts + '/' + id)
    .set(session)
    .expect(200);
  expect(dataOf(part.body)).toMatchObject({
    currentStock: '1.25',
    isLowStock: true,
    lastUnitPrice: { amount: '18.50', currency: 'PHP' },
  });
});

it('reuses a failed request key and records exactly one concurrent receipt', async () => {
  const [part, session] = await Promise.all([partFixture(), sessionFor()]);
  const headers = { ...session, 'Idempotency-Key': randomUUID() };
  const body = {
    type: 'RECEIVED',
    sparePartId: part.id,
    unitPrice: '0.00',
    movementDate,
  };
  await http()
    .post(movements)
    .set(headers)
    .send({ ...body, quantity: '0.00' })
    .expect(400);
  const send = () =>
    http()
      .post(movements)
      .set(headers)
      .send({ ...body, quantity: '1.00' });
  const attempts = await Promise.all([send(), send(), send()]);
  expect(attempts.some(({ status }) => status === 201)).toBe(true);
  for (const reply of attempts) {
    expect([201, 409]).toContain(reply.status);
    if (reply.status === 409)
      expect(errorOf(reply.body).code).toBe('IDEMPOTENCY_IN_PROGRESS');
  }
  const replay = await send().expect(201);
  const first = attempts.find(({ status }) => status === 201);
  expect(dataOf(replay.body)).toEqual(dataOf(first?.body));
  expect(
    await prisma.stockMovement.count({ where: { sparePartId: part.id } }),
  ).toBe(1);
});

it('refuses a personal vehicle and a missing vehicle', async () => {
  const [part, department, session] = await Promise.all([
    partFixture(),
    createLookupValue(prisma, { type: 'DEPARTMENT' }),
    sessionFor(),
  ]);
  const plateNumber = uniquePlate();
  const vehicle = await prisma.vehicle.create({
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
  const body = {
    type: 'ISSUED',
    sparePartId: part.id,
    quantity: '1.00',
    movementDate,
  };
  const refused = await http()
    .post(movements)
    .set(session)
    .send({ ...body, vehicleId: vehicle.id })
    .expect(422);
  expect(errorOf(refused.body).code).toBe('VEHICLE_NOT_COMPANY');
  await http()
    .post(movements)
    .set(session)
    .send({ ...body, vehicleId: randomUUID() })
    .expect(404);
});

it('rejects zero quantity, and rejects an unknown part on a valid receipt', async () => {
  const session = await sessionFor();
  const body = {
    type: 'RECEIVED',
    sparePartId: randomUUID(),
    unitPrice: '1.00',
    movementDate: '2026-11-30',
  };
  await http()
    .post(movements)
    .set(session)
    .send({ ...body, quantity: '0.00' })
    .expect(400);
  await http()
    .post(movements)
    .set(session)
    .send({ ...body, quantity: '1.00' })
    .expect(404);
});

it('records issues and returns, rejects excess and other-vehicle returns, and guards manual adjustments', async () => {
  const [part, vehicle, other, session] = await Promise.all([
    partFixture(),
    createCompanyVehicle(prisma),
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const post = (body: object) =>
    http()
      .post(movements)
      .set(session)
      .send({ sparePartId: part.id, movementDate, ...body });
  // TC-BR-43: a movement is dated from 2000 up to Manila today.
  pinClock(new Date('2026-11-30T15:59:00.000Z'));
  for (const day of ['1999-12-31', '2026-12-01']) {
    const response = await post({
      type: 'RECEIVED',
      quantity: '4.25',
      unitPrice: '10.00',
      movementDate: day,
    }).expect(400);
    expect(errorOf(response.body).details).toMatchObject([
      { field: 'movementDate' },
    ]);
  }
  await post({
    type: 'RECEIVED',
    quantity: '1.00',
    unitPrice: '10.00',
    movementDate: '2000-01-01',
  }).expect(201);
  await post({ type: 'RECEIVED', quantity: '3.25', unitPrice: '10.00' }).expect(
    201,
  );
  const issue = await post({
    type: 'ISSUED',
    quantity: '1.25',
    vehicleId: vehicle.id,
  }).expect(201);
  expect(dataOf(issue.body)).toMatchObject({
    quantityChange: '-1.25',
    stockAfter: '3.00',
    vehicle: { id: vehicle.id },
    movementDate,
  });
  await post({
    type: 'ISSUED',
    quantity: '1.00',
    vehicleId: vehicle.id,
    jobOrderId: randomUUID(),
  }).expect(404);
  const returned = await post({
    type: 'RETURNED',
    quantity: '1.00',
    vehicleId: vehicle.id,
  }).expect(201);
  expect(dataOf(returned.body)).toMatchObject({
    quantityChange: '1.00',
    stockAfter: '4.00',
  });
  for (const vehicleId of [other.id, vehicle.id]) {
    const denied = await post({
      type: 'RETURNED',
      quantity: '0.50',
      vehicleId,
    }).expect(422);
    expect(errorOf(denied.body).code).toBe('RETURN_EXCEEDS_ISSUED');
  }
  const ledger = await http()
    .get(movements)
    .set(session)
    .query({ vehicleId: vehicle.id, from: movementDate, to: movementDate })
    .expect(200);
  expect(dataOf(ledger.body)).toEqual([
    dataOf(returned.body),
    dataOf(issue.body),
  ]);
  await post({ type: 'ADJUSTED', quantityChange: '-0.25', reason: '' }).expect(
    400,
  );
  const belowZero = await post({
    type: 'ADJUSTED',
    quantityChange: '-4.01',
    reason: 'Count correction',
  }).expect(422);
  expect(errorOf(belowZero.body)).toMatchObject({
    code: 'INSUFFICIENT_STOCK',
    message: 'Available stock: 4.00.',
  });
  const adjusted = await post({
    type: 'ADJUSTED',
    quantityChange: '-0.25',
    reason: 'Count correction',
  }).expect(201);
  expect(dataOf(adjusted.body)).toMatchObject({
    stockAfter: '3.75',
    reason: 'Count correction',
  });
});

it('serializes ten parallel issues and leaves the snapshot equal to the ledger sum', async () => {
  const [part, vehicle, session] = await Promise.all([
    partFixture(),
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const post = (body: object) =>
    http()
      .post(movements)
      .set(session)
      .send({ sparePartId: part.id, movementDate, ...body });
  await post({ type: 'RECEIVED', quantity: '4.00', unitPrice: '10.00' }).expect(
    201,
  );
  const responses = await Promise.all(
    Array.from({ length: 10 }, () =>
      post({ type: 'ISSUED', quantity: '1.00', vehicleId: vehicle.id }),
    ),
  );
  expect(responses.map(({ status }) => status).sort()).toEqual([
    201, 201, 201, 201, 422, 422, 422, 422, 422, 422,
  ]);
  for (const denied of responses.filter(({ status }) => status === 422)) {
    expect(errorOf(denied.body)).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      message: 'Available stock: 0.00.',
    });
  }
  const snapshot = await prisma.sparePart.findUniqueOrThrow({
    where: { id: part.id },
  });
  const { _sum } = await prisma.stockMovement.aggregate({
    where: { sparePartId: part.id },
    _sum: { quantityChange: true },
  });
  expect(snapshot.currentStock.toFixed(2)).toBe('0.00');
  expect(_sum.quantityChange?.toFixed(2)).toBe('0.00');
});

it('refuses to issue a part to a Disposed vehicle but still takes a return (AC-34.2)', async () => {
  const [part, vehicle, session] = await Promise.all([
    partFixture(),
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const move = (type: string, extra: object) =>
    http()
      .post(movements)
      .set(session)
      .send({
        type,
        sparePartId: part.id,
        quantity: '1.00',
        movementDate,
        ...extra,
      });
  await move('RECEIVED', { quantity: '5.00', unitPrice: '10.00' }).expect(201);
  await move('ISSUED', { vehicleId: vehicle.id }).expect(201);
  await prisma.vehicle.update({
    where: { id: vehicle.id },
    data: {
      manualStatus: 'DISPOSED',
      manualStatusReason: 'Sold',
      manualStatusSetAt: new Date(),
    },
  });
  const refused = await move('ISSUED', { vehicleId: vehicle.id }).expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'VEHICLE_DISPOSED',
    details: [{ field: 'vehicleId' }],
  });
  await move('RETURNED', { vehicleId: vehicle.id }).expect(201);
});

it('locks the unit once a part has stock records (AC-33.3)', async () => {
  const [part, session] = await Promise.all([partFixture(), sessionFor()]);
  const edit = (json: object) =>
    http()
      .patch(parts + '/' + part.id)
      .set(session)
      .send(json);
  await edit({ unit: 'PIECES' }).expect(200);
  await http()
    .post(movements)
    .set(session)
    .send({
      type: 'RECEIVED',
      sparePartId: part.id,
      quantity: '5.00',
      unitPrice: '10.00',
      movementDate,
    })
    .expect(201);
  const refused = await edit({ unit: 'LITER' }).expect(422);
  expect(errorOf(refused.body)).toMatchObject({
    code: 'PART_UNIT_LOCKED',
    details: [{ field: 'unit' }],
  });
  await edit({ unit: 'PIECES', name: 'Renamed ' + randomUUID() }).expect(200);
});

it('guards ledger reads and writes and refuses inactive parts', async () => {
  const [part, session, fleet, viewer] = await Promise.all([
    partFixture(),
    sessionFor(),
    sessionFor('FLEET_OFFICER'),
    sessionFor('VIEWER'),
  ]);
  const body = {
    type: 'RECEIVED',
    sparePartId: part.id,
    quantity: '1.00',
    unitPrice: '10.00',
    movementDate,
  };
  await http().get(movements).expect(401);
  await http().post(movements).send(body).expect(401);
  await http().get(movements).set(fleet).expect(403);
  await http().post(movements).set(fleet).send(body).expect(403);
  await http().get(movements).set(viewer).expect(200);
  await http().post(movements).set(viewer).send(body).expect(403);
  await http()
    .get(movements)
    .set(session)
    .query({ from: '2026-12-01', to: movementDate })
    .expect(400);
  await http()
    .patch(parts + '/' + part.id)
    .set(session)
    .send({ isActive: false })
    .expect(200);
  const denied = await http()
    .post(movements)
    .set(session)
    .send(body)
    .expect(422);
  expect(errorOf(denied.body).code).toBe('PART_INACTIVE');
});

it('rolls back all job-order material issues when any part is short', async () => {
  const [a, b, vehicle, user, session] = await Promise.all([
    partFixture(),
    partFixture(),
    createCompanyVehicle(prisma),
    createUser(prisma),
    sessionFor(),
  ]);
  const [first, second] = [a, b].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
  const order = await http()
    .post('/api/v1/job-orders')
    .set(session)
    .send({
      serviceType: 'REPAIR',
      vehicleId: vehicle.id,
      dateRequested: movementDate,
      complaint: 'Stock rollback fixture',
    })
    .expect(201);
  const { id: jobOrderId } = dataOf(order.body) as { id: string };
  await http()
    .post(movements)
    .set(session)
    .send({
      type: 'RECEIVED',
      sparePartId: first.id,
      quantity: '2.00',
      unitPrice: '10.00',
      movementDate,
    })
    .expect(201);
  const data = {
    quantity: new Prisma.Decimal('1.00'),
    vehicleId: vehicle.id,
    jobOrderId,
    movementDate: new Date(movementDate),
    createdById: user.id,
  };
  await expect(
    prisma.$transaction((tx) =>
      sparePartsService().issueForJobOrder(
        [
          { ...data, sparePartId: second.id },
          { ...data, sparePartId: first.id },
        ],
        tx,
      ),
    ),
  ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
  expect(
    await prisma.stockMovement.count({
      where: { jobOrderId: data.jobOrderId },
    }),
  ).toBe(0);
  const snapshot = await prisma.sparePart.findUniqueOrThrow({
    where: { id: first.id },
  });
  expect(snapshot.currentStock.toFixed(2)).toBe('2.00');
});

it('takes the vehicle before the part when recording a return, like a job order completion (#415)', async () => {
  const [part, vehicle, session] = await Promise.all([
    partFixture(),
    createCompanyVehicle(prisma),
    sessionFor(),
  ]);
  const move = (body: object) =>
    http()
      .post(movements)
      .set(session)
      .send({
        sparePartId: part.id,
        quantity: '1.00',
        movementDate,
        ...body,
      });
  await move({ type: 'RECEIVED', unitPrice: '10.00' }).expect(201);
  await move({ type: 'ISSUED', vehicleId: vehicle.id }).expect(201);

  const { pending } = await prisma.$transaction(async (tx) => {
    const [connection] = await tx.$queryRaw<{ pid: number }[]>`
      SELECT pg_backend_pid() AS pid
    `;
    await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${vehicle.id}::uuid FOR UPDATE`;
    const pending = move({ type: 'RETURNED', vehicleId: vehicle.id }).then(
      (response) => response,
    );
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
    // Fails if the waiting return already holds the part.
    await tx.$queryRaw`SELECT id FROM spare_parts WHERE id = ${part.id}::uuid FOR UPDATE NOWAIT`;
    return { pending };
  });
  expect((await pending).status).toBe(201);
});
