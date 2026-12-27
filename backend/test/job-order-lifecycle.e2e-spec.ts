import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { Prisma } from '#src/generated/prisma/client.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { http, pinClock, prisma, sessionFor } from './stock-api-harness.js';

const orders = '/api/v1/job-orders';

async function approve(
  path: string,
  author: Awaited<ReturnType<typeof sessionFor>>,
  approver: Awaited<ReturnType<typeof sessionFor>>,
) {
  await http()
    .post(path + '/submit')
    .set(author)
    .expect(200);
  await http()
    .post(path + '/approve')
    .set(approver)
    .send(await shownVersion(path, approver))
    .expect(200);
}

/** The version an approver sees when they open the job order. */
async function shownVersion(
  path: string,
  reader: Awaited<ReturnType<typeof sessionFor>>,
) {
  const shown = await http().get(path).set(reader).expect(200);
  const { updatedAt } = dataOf(shown.body) as { updatedAt: string };
  return { expectedUpdatedAt: updatedAt };
}

async function fixture(
  actor: Awaited<ReturnType<typeof sessionFor>>,
  materials: object[] = [],
) {
  const vehicle = await createCompanyVehicle(prisma);
  const response = await http()
    .post(orders)
    .set(actor)
    .send({
      serviceType: 'REPAIR',
      vehicleId: vehicle.id,
      dateRequested: '2026-11-29',
      complaint: 'Test lifecycle',
      materials,
    })
    .expect(201);
  const { id } = dataOf(response.body) as { id: string };
  return { id, path: orders + '/' + id, vehicle };
}

it('rejects self-approval and settles simultaneous decisions once', async () => {
  const [submitter, a, b, viewer] = await Promise.all([
    sessionFor('MAINTENANCE_OFFICER', true),
    sessionFor('VIEWER', true),
    sessionFor('FLEET_OFFICER', true),
    sessionFor('VIEWER'),
  ]);
  const { path, id, vehicle } = await fixture(submitter);
  const submitted = await http()
    .post(path + '/submit')
    .set(submitter)
    .expect(200);
  expect(dataOf(submitted.body)).toMatchObject({ status: 'FOR_APPROVAL' });
  const [queue, ownList, viewerList] = await Promise.all([
    http()
      .get(orders + '?awaitingMyApproval=true')
      .set(a)
      .expect(200),
    http().get(orders).set(submitter).expect(200),
    http().get(orders).set(viewer).expect(200),
  ]);
  expect(dataOf(queue.body)).toMatchObject([
    { id, approvalActions: ['approve', 'return'] },
  ]);
  expect(dataOf(ownList.body)).toMatchObject([
    { id, approvalActions: ['return'] },
  ]);
  expect(dataOf(viewerList.body)).toMatchObject([{ id, approvalActions: [] }]);
  const version = await shownVersion(path, a);
  const self = await http()
    .post(path + '/approve')
    .set(submitter)
    .send(version)
    .expect(403);
  expect(errorOf(self.body).message).toBe(
    'Another approver must approve this job order',
  );
  const mine = await http().get('/api/v1/auth/me').set(a).expect(200);
  expect(dataOf(mine.body)).toMatchObject({
    counts: { awaitingMyApproval: 1 },
  });
  const decisions = await Promise.all([
    http()
      .post(path + '/approve')
      .set(a)
      .send(version),
    http()
      .post(path + '/approve')
      .set(b)
      .send(version),
  ]);
  expect(decisions.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(
    errorOf(decisions.find(({ status }) => status === 409)?.body).code,
  ).toBe('JOB_ORDER_STATE_CHANGED');
  const events = await http()
    .get(path + '/events')
    .set(a)
    .expect(200);
  expect(
    (dataOf(events.body) as { action: string }[]).map(({ action }) => action),
  ).toEqual(['CREATE', 'SUBMIT', 'APPROVE']);
  expect(
    await prisma.jobOrderEvent.count({
      where: { jobOrderId: id, action: 'APPROVE' },
    }),
  ).toBe(1);
  expect(
    (await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } }))
      .derivedStatus,
  ).toBe('UNDER_REPAIR');
});

it('approves only the version the approver saw (AC-20.6)', async () => {
  const [author, approver] = await Promise.all([
    sessionFor(),
    sessionFor('VIEWER', true),
  ]);
  const { id, path } = await fixture(author);
  await http()
    .post(path + '/submit')
    .set(author)
    .expect(200);
  const queue = await http()
    .get(orders + '?awaitingMyApproval=true')
    .set(approver)
    .expect(200);
  const [row] = dataOf(queue.body) as { id: string; updatedAt: string }[];
  expect(row.id).toBe(id);
  await http()
    .patch(path)
    .set(author)
    .send({ otherCost: '250.00' })
    .expect(200);

  const stale = await http()
    .post(path + '/approve')
    .set(approver)
    .send({ expectedUpdatedAt: row.updatedAt })
    .expect(409);
  expect(errorOf(stale.body)).toMatchObject({
    code: 'JOB_ORDER_STATE_CHANGED',
    message:
      'This job order changed after you opened it. Review the latest version, then approve.',
  });
  await http()
    .post(path + '/approve')
    .set(approver)
    .expect(400);
  await expect(
    prisma.jobOrder.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ status: 'FOR_APPROVAL', approvedById: null });

  await http()
    .post(path + '/approve')
    .set(approver)
    .send(await shownVersion(path, approver))
    .expect(200);
});

it('refuses approval by the submitter and by whoever changed the scope or cost while For approval (AC-20.7)', async () => {
  const [author, editor, approver] = await Promise.all([
    sessionFor('MAINTENANCE_OFFICER', true),
    sessionFor('MAINTENANCE_OFFICER', true),
    sessionFor('VIEWER', true),
  ]);
  const { path } = await fixture(author);
  const post = (action: string, session: typeof author, body: object = {}) =>
    http()
      .post(path + '/' + action)
      .set(session)
      .send(body);
  const edit = (body: object) =>
    http().patch(path).set(editor).send(body).expect(200);
  const refuses = async (session: typeof author) => {
    const refused = await post(
      'approve',
      session,
      await shownVersion(path, session),
    ).expect(403);
    expect(errorOf(refused.body).message).toBe(
      'Another approver must approve this job order',
    );
  };
  const waiting = async (session: typeof author) => {
    const queue = await http()
      .get(orders + '?awaitingMyApproval=true')
      .set(session)
      .expect(200);
    return (dataOf(queue.body) as unknown[]).length;
  };
  await post('submit', author).expect(200);
  await edit({ remarks: 'Not a scope or cost change.' });
  expect(await waiting(editor)).toBe(1);

  const edited = await edit({ otherCost: '9500.00' });
  expect(
    (dataOf(edited.body) as { allowedActions: string[] }).allowedActions,
  ).not.toContain('approve');
  await refuses(editor);
  await refuses(author);
  expect(await waiting(editor)).toBe(0);
  expect(await waiting(author)).toBe(0);
  expect(await waiting(approver)).toBe(1);

  // Returning and resubmitting keeps the editor's change, so it keeps the rule.
  await post('return', editor, { note: 'Check the cost.' }).expect(200);
  await post('submit', author).expect(200);
  await refuses(editor);
  await post('approve', approver, await shownVersion(path, approver)).expect(
    200,
  );

  // Someone else approved the figures, so the next round starts clean.
  await http()
    .patch(path)
    .set(author)
    .send({ otherCost: '9600.00', confirmWarnings: ['APPROVAL_WILL_RESET'] })
    .expect(200);
  await post('submit', author).expect(200);
  await post('approve', editor, await shownVersion(path, editor)).expect(200);
});

it('still refuses the first submitter after a return and a resubmission by someone else (AC-20.7)', async () => {
  const [first, second, approver] = await Promise.all([
    sessionFor('MAINTENANCE_OFFICER', true),
    sessionFor('MAINTENANCE_OFFICER', true),
    sessionFor('VIEWER', true),
  ]);
  const { path } = await fixture(first);
  const post = (action: string, session: typeof first, body: object = {}) =>
    http()
      .post(path + '/' + action)
      .set(session)
      .send(body);
  await post('submit', first).expect(200);
  await post('return', approver, { note: 'Check the cost.' }).expect(200);
  await post('submit', second).expect(200);
  await post('approve', first, await shownVersion(path, first)).expect(403);
  await post('approve', second, await shownVersion(path, second)).expect(403);
  await post('approve', approver, await shownVersion(path, approver)).expect(
    200,
  );
});

it('checks effective Start and Complete dates using Manila today before lifecycle writes', async () => {
  const now = new Date('2026-11-29T16:00:00.000Z');
  pinClock(now);
  const [author, approver] = await Promise.all([
    sessionFor(),
    sessionFor('VIEWER', true),
  ]);
  const { id, path } = await fixture(author);
  await approve(path, author, approver);
  const start = (json?: object) =>
    http()
      .post(path + '/start')
      .set(author)
      .send(json);
  const complete = (dateCompleted: string) =>
    http()
      .post(path + '/complete')
      .set(author)
      .send({ dateCompleted });
  for (const dateStarted of ['2026-12-01', '0000-01-01', '9999-12-31']) {
    const rejectStart = await start({ dateStarted }).expect(400);
    expect(errorOf(rejectStart.body).details).toMatchObject([
      { field: 'dateStarted' },
    ]);
  }

  await prisma.jobOrder.update({
    where: { id },
    data: { dateCompleted: new Date('2026-11-29') },
  });
  const tooLate = await start({}).expect(400);
  expect(errorOf(tooLate.body).details).toMatchObject([
    { field: 'dateStarted' },
  ]);
  const patch = (json: object) => http().patch(path).set(author).send(json);
  await patch({ dateCompleted: null }).expect(200);
  const started = await start({}).expect(200);
  expect(dataOf(started.body)).toMatchObject({ dateStarted: manilaDate(now) });
  for (const day of ['2026-11-29', '2026-12-01', '0000-01-01', '9999-12-31']) {
    const response = await complete(day).expect(400);
    expect(errorOf(response.body).details).toMatchObject([
      { field: 'dateCompleted' },
    ]);
  }
  for (const field of ['dateStarted', 'dateCompleted'] as const) {
    for (const day of ['0000-01-01', '1999-12-31', '9999-12-31']) {
      const response = await patch({ [field]: day }).expect(400);
      expect(errorOf(response.body).details).toMatchObject([{ field }]);
    }
  }
  await expect(
    prisma.jobOrder.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({
    dateStarted: new Date('2026-11-30'),
    dateCompleted: null,
  });
  const historical = await patch({
    dateStarted: '2000-01-01',
    dateCompleted: '2000-01-01',
  }).expect(200);
  expect(dataOf(historical.body)).toMatchObject({
    dateStarted: '2000-01-01',
    dateCompleted: '2000-01-01',
  });
  await patch({ dateStarted: null, dateCompleted: null }).expect(200);
  const noStart = await complete(manilaDate(now)).expect(422);
  expect(errorOf(noStart.body)).toMatchObject({
    code: 'JOB_ORDER_START_DATE_REQUIRED',
  });
  await expect(
    prisma.jobOrder.findUniqueOrThrow({ where: { id } }),
  ).resolves.toMatchObject({ status: 'IN_PROGRESS', dateStarted: null });
  expect(
    await prisma.jobOrderEvent.count({
      where: { jobOrderId: id, action: 'COMPLETE' },
    }),
  ).toBe(0);
  expect(await prisma.stockMovement.count({ where: { jobOrderId: id } })).toBe(
    0,
  );
  await patch({ dateStarted: manilaDate(now) }).expect(200);
  await complete(manilaDate(now)).expect(200);

  const minimum = await fixture(author);
  await approve(minimum.path, author, approver);
  const firstDay = '2000-01-01';
  const startedOnFirstDay = await http()
    .post(minimum.path + '/start')
    .set(author)
    .send({ dateStarted: firstDay })
    .expect(200);
  expect(dataOf(startedOnFirstDay.body)).toMatchObject({
    dateStarted: firstDay,
  });
  const completedOnFirstDay = await http()
    .post(minimum.path + '/complete')
    .set(author)
    .send({ dateCompleted: firstDay })
    .expect(200);
  expect(dataOf(completedOnFirstDay.body)).toMatchObject({
    dateCompleted: firstDay,
  });
});

it('validates lifecycle request bodies and applies the route permissions', async () => {
  const [author, viewer, approver] = await Promise.all([
    sessionFor(),
    sessionFor('VIEWER'),
    sessionFor('VIEWER', true),
  ]);
  const { path } = await fixture(author);
  const missing = orders + '/' + randomUUID();
  const actions = {
    submit: undefined,
    return: { note: 'Review' },
    approve: { expectedUpdatedAt: '2026-11-30T00:00:00.000Z' },
    start: undefined,
    hold: { reason: 'Parts' },
    resume: undefined,
    complete: { dateCompleted: '2026-11-30' },
    cancel: { reason: 'Duplicated' },
  };
  for (const [action, body] of Object.entries(actions)) {
    const approval = action === 'approve' || action === 'return';
    const attempt = (target: string) => {
      const request = http().post(target + '/' + action);
      return body ? request.send(body) : request;
    };
    await attempt(path).expect(401);
    await attempt(path).set(viewer).expect(403);
    await attempt(missing)
      .set(approval ? approver : author)
      .expect(404);
  }
  for (const route of ['events', 'history']) {
    await http()
      .get(path + '/' + route)
      .expect(401);
    await http()
      .get(path + '/' + route)
      .set(await sessionFor('FLEET_OFFICER'))
      .expect(403);
    await http()
      .get(missing + '/' + route)
      .set(viewer)
      .expect(404);
  }
  await http()
    .post(path + '/return')
    .set(approver)
    .send({ note: ' ' })
    .expect(400);
  await http()
    .post(path + '/hold')
    .set(author)
    .send({ reason: '' })
    .expect(400);
  await http()
    .post(path + '/cancel')
    .set(author)
    .send({})
    .expect(400);
  await http()
    .post(path + '/complete')
    .set(author)
    .send({ dateCompleted: 'invalid' })
    .expect(400);
  await http()
    .post(path + '/start')
    .set(author)
    .send({ dateStarted: 'invalid' })
    .expect(400);
  const invalid = await http()
    .post(path + '/start')
    .set(author)
    .expect(422);
  expect(errorOf(invalid.body).code).toBe('INVALID_TRANSITION');
});

it('returns with a note, preserves approval on non-scope edits, and resets after confirmation', async () => {
  const [author, approver] = await Promise.all([
    sessionFor(),
    sessionFor('VIEWER', true),
  ]);
  const { path, vehicle } = await fixture(author);
  await http()
    .post(path + '/submit')
    .set(author)
    .expect(200);
  const returned = await http()
    .post(path + '/return')
    .set(approver)
    .send({ note: 'Clarify the work' })
    .expect(200);
  expect(dataOf(returned.body)).toMatchObject({
    status: 'DRAFT',
    returnNote: 'Clarify the work',
  });
  await approve(path, author, approver);
  const edited = await http()
    .patch(path)
    .set(author)
    .send({ diagnosis: 'Loose connector', remarks: 'Recheck' })
    .expect(200);
  expect(dataOf(edited.body)).toMatchObject({
    status: 'APPROVED',
    diagnosis: 'Loose connector',
  });

  const proposed = {
    serviceType: 'MAINTENANCE',
    workDescription: 'Replace connector',
  };
  const first = await http().patch(path).set(author).send(proposed).expect(422);
  expect(errorOf(first.body)).toMatchObject({
    code: 'CONFIRMATION_REQUIRED',
    details: [{ code: 'APPROVAL_WILL_RESET' }],
  });
  const unchanged = await http().get(path).set(author).expect(200);
  expect(dataOf(unchanged.body)).toMatchObject({
    status: 'APPROVED',
    serviceType: 'REPAIR',
  });
  const reset = await http()
    .patch(path)
    .set(author)
    .send({ ...proposed, confirmWarnings: ['APPROVAL_WILL_RESET'] })
    .expect(200);
  expect(dataOf(reset.body)).toMatchObject({
    status: 'DRAFT',
    serviceType: 'MAINTENANCE',
    approvedAt: null,
  });
  expect(
    (await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } }))
      .derivedStatus,
  ).toBe('AVAILABLE');

  await approve(path, author, approver);
  const started = await http()
    .post(path + '/start')
    .set(author)
    .expect(200);
  expect(dataOf(started.body)).toMatchObject({
    status: 'IN_PROGRESS',
    dateStarted: manilaDate(new Date()),
  });
  const held = await http()
    .post(path + '/hold')
    .set(author)
    .send({ reason: 'Wait for parts' })
    .expect(200);
  expect(dataOf(held.body)).toMatchObject({
    status: 'ON_HOLD',
    holdReason: 'Wait for parts',
  });
  expect(
    (await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } }))
      .derivedStatus,
  ).toBe('UNDER_MAINTENANCE');
  const resumed = await http()
    .post(path + '/resume')
    .set(author)
    .expect(200);
  expect(dataOf(resumed.body)).toMatchObject({
    status: 'IN_PROGRESS',
    holdReason: null,
  });
  const resubmit = await http()
    .patch(path)
    .set(author)
    .send({ otherCost: '20.00', confirmWarnings: ['APPROVAL_WILL_RESET'] })
    .expect(200);
  expect(dataOf(resubmit.body)).toMatchObject({
    status: 'FOR_APPROVAL',
    approvedAt: null,
    otherCost: { amount: '20.00' },
  });

  const cancelled = await http()
    .post(path + '/cancel')
    .set(author)
    .send({ reason: 'Duplicate request' })
    .expect(200);
  expect(dataOf(cancelled.body)).toMatchObject({
    status: 'CANCELLED',
    cancelReason: 'Duplicate request',
    allowedActions: ['changeNumber'],
  });
  expect(
    errorOf(
      (
        await http()
          .patch(path)
          .set(author)
          .send({ remarks: 'Locked' })
          .expect(422)
      ).body,
    ).code,
  ).toBe('JOB_ORDER_LOCKED');
  const events = await http()
    .get(path + '/events')
    .set(author)
    .expect(200);
  expect(dataOf(events.body)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ action: 'RETURN', note: 'Clarify the work' }),
      expect.objectContaining({
        action: 'REOPEN_FOR_CHANGE',
        fromStatus: 'APPROVED',
        toStatus: 'DRAFT',
      }),
      expect.objectContaining({
        action: 'REOPEN_FOR_CHANGE',
        fromStatus: 'IN_PROGRESS',
        toStatus: 'FOR_APPROVAL',
      }),
      expect.objectContaining({ action: 'CANCEL', note: 'Duplicate request' }),
    ]),
  );
  const history = await http()
    .get(path + '/history')
    .set(author)
    .query({ pageSize: 2 })
    .expect(200);
  expect(dataOf(history.body)).toHaveLength(2);
});

it('returns both warnings when a cost change also lowers the odometer', async () => {
  const [author, approver] = await Promise.all([
    sessionFor(),
    sessionFor('VIEWER', true),
  ]);
  const { path, vehicle } = await fixture(author);
  await http()
    .post(orders)
    .set(author)
    .send({
      serviceType: 'REPAIR',
      vehicleId: vehicle.id,
      dateRequested: '2026-11-30',
      complaint: 'Odometer fixture',
      odometer: '1000.0',
    })
    .expect(201);
  await approve(path, author, approver);
  const response = await http()
    .patch(path)
    .set(author)
    .send({ otherCost: '1.00', odometer: '999.0' })
    .expect(422);
  const { code, details } = errorOf(response.body);
  expect(code).toBe('CONFIRMATION_REQUIRED');
  expect((details as { code: string }[]).map(({ code }) => code)).toEqual([
    'ODOMETER_BELOW_LATEST',
    'APPROVAL_WILL_RESET',
  ]);
});

it('completes and issues every linked line atomically, reporting all shortages first', async () => {
  const makePart = (name: string) =>
    prisma.sparePart.create({
      data: { name, unit: 'LITER', condition: 'NEW', source: 'PURCHASED' },
    });
  const [author, approver, a, b] = await Promise.all([
    sessionFor(),
    sessionFor('VIEWER', true),
    makePart('Stock fixture A'),
    makePart('Stock fixture B'),
  ]);
  const material = {
    description: 'Fixture',
    unit: 'Liter',
    unitPrice: '1.00',
    quantity: '1.25',
  };
  const { path, id, vehicle } = await fixture(author, [
    { ...material, sparePartId: a.id },
    { ...material, sparePartId: a.id },
    { ...material, sparePartId: b.id },
  ]);
  await approve(path, author, approver);
  await http()
    .post(path + '/start')
    .set(author)
    .send({ dateStarted: '2026-11-30' })
    .expect(200);
  const dateCompleted = '2026-12-01';
  const complete = () =>
    http()
      .post(path + '/complete')
      .set(author)
      .send({ dateCompleted });
  const blocked = await complete().expect(422);
  const problem = errorOf(blocked.body);
  expect(problem.code).toBe('INSUFFICIENT_STOCK');
  const details = (problem.details as { message: string }[])
    .map(({ message }) => message)
    .join(' ');
  expect(details).toContain(a.code);
  expect(details).toContain(b.code);
  expect(await prisma.stockMovement.count({ where: { jobOrderId: id } })).toBe(
    0,
  );
  expect(
    (await prisma.jobOrder.findUniqueOrThrow({ where: { id } })).status,
  ).toBe('IN_PROGRESS');
  expect(
    await prisma.jobOrderEvent.count({
      where: { jobOrderId: id, action: 'COMPLETE' },
    }),
  ).toBe(0);
  for (const part of [a, b]) {
    await http()
      .post('/api/v1/stock-movements')
      .set(author)
      .send({
        type: 'RECEIVED',
        sparePartId: part.id,
        quantity: '4.00',
        unitPrice: '1.00',
        movementDate: dateCompleted,
      })
      .expect(201);
  }
  const finished = await complete().expect(200);
  expect(dataOf(finished.body)).toMatchObject({
    status: 'COMPLETED',
    dateCompleted,
    allowedActions: ['changeNumber', 'attachReceipt'],
  });
  await complete().expect(409);
  expect(
    await prisma.stockMovement.count({
      where: { jobOrderId: id, type: 'ISSUED' },
    }),
  ).toBe(3);
  expect(
    (
      await prisma.sparePart.findUniqueOrThrow({ where: { id: a.id } })
    ).currentStock.toFixed(2),
  ).toBe('1.50');
  expect(
    (await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } }))
      .derivedStatus,
  ).toBe('AVAILABLE');

  const cancel = await fixture(author, [{ ...material, sparePartId: a.id }]);
  await http()
    .post(cancel.path + '/cancel')
    .set(author)
    .send({ reason: 'Cancelled before work' })
    .expect(200);
  expect(
    await prisma.stockMovement.count({ where: { jobOrderId: cancel.id } }),
  ).toBe(0);
});

it('issues only what was not already issued by hand, net of returns (TC-BR-22)', async () => {
  pinClock(new Date('2026-12-01T01:00:00.000Z'));
  const [author, approver, part] = await Promise.all([
    sessionFor('MAINTENANCE_OFFICER'),
    sessionFor('VIEWER', true),
    prisma.sparePart.create({
      data: {
        name: 'Issued by hand',
        unit: 'PIECES',
        source: 'PURCHASED',
        condition: 'NEW',
        minimumStock: 0,
      },
    }),
  ]);
  const line = {
    description: 'Fixture',
    unit: 'Piece',
    unitPrice: '1.00',
    sparePartId: part.id,
  };
  const { path, id, vehicle } = await fixture(author, [
    { ...line, quantity: '3.00' },
    { ...line, quantity: '2.00' },
  ]);
  const move = (body: object) =>
    http()
      .post('/api/v1/stock-movements')
      .set(author)
      .send({ sparePartId: part.id, movementDate: '2026-12-01', ...body })
      .expect(201);
  const forVehicle = { vehicleId: vehicle.id };
  await move({ type: 'RECEIVED', quantity: '9.00', unitPrice: '1.00' });
  // An older issue to the vehicle isn't the job order's, and it stays outstanding.
  await move({ type: 'ISSUED', quantity: '2.00', ...forVehicle });
  await move({
    type: 'ISSUED',
    quantity: '4.00',
    jobOrderId: id,
    ...forVehicle,
  });
  await move({ type: 'RETURNED', quantity: '1.00', ...forVehicle });
  await approve(path, author, approver);
  await http()
    .post(path + '/start')
    .set(author)
    .send({})
    .expect(200);
  // Stock is 4: enough for the 2 still needed, not for all 5 again.
  await http()
    .post(path + '/complete')
    .set(author)
    .send({ dateCompleted: '2026-12-01' })
    .expect(200);
  const issued = await prisma.stockMovement.findMany({
    where: { jobOrderId: id },
    orderBy: { createdAt: 'asc' },
  });
  expect(issued.map(({ quantityChange }) => quantityChange.toFixed(2))).toEqual(
    ['-4.00', '-2.00'],
  );
  await expect(
    prisma.sparePart.findUniqueOrThrow({ where: { id: part.id } }),
  ).resolves.toMatchObject({ currentStock: new Prisma.Decimal(2) });
});

it('completes with a part deactivated during the work and issues it (TC-BR-22)', async () => {
  pinClock(new Date('2026-12-01T01:00:00.000Z'));
  const [author, approver, part] = await Promise.all([
    sessionFor('MAINTENANCE_OFFICER'),
    sessionFor('VIEWER', true),
    prisma.sparePart.create({
      data: {
        name: 'Discontinued part',
        unit: 'PIECES',
        source: 'PURCHASED',
        condition: 'NEW',
        minimumStock: 0,
        currentStock: 5,
      },
    }),
  ]);
  const { path } = await fixture(author, [
    {
      description: 'Fixture',
      unit: 'Piece',
      unitPrice: '1.00',
      sparePartId: part.id,
      quantity: '2.00',
    },
  ]);
  await approve(path, author, approver);
  await http()
    .post(path + '/start')
    .set(author)
    .send({})
    .expect(200);
  await prisma.sparePart.update({
    where: { id: part.id },
    data: { isActive: false },
  });
  await http()
    .post(path + '/complete')
    .set(author)
    .send({ dateCompleted: '2026-12-01' })
    .expect(200);
  await expect(
    prisma.sparePart.findUniqueOrThrow({ where: { id: part.id } }),
  ).resolves.toMatchObject({
    isActive: false,
    currentStock: new Prisma.Decimal(3),
  });
});

it('changes only the number on completed and cancelled job orders and audits it (AC-17.5)', async () => {
  const [officer, approver] = await Promise.all([
    sessionFor('MAINTENANCE_OFFICER', true),
    sessionFor('VIEWER', true),
  ]);
  const [done, dropped] = await Promise.all([
    fixture(officer),
    fixture(officer),
  ]);
  await approve(done.path, officer, approver);
  await http()
    .post(done.path + '/start')
    .set(officer)
    .send({})
    .expect(200);
  await http()
    .post(done.path + '/complete')
    .set(officer)
    .send({ dateCompleted: manilaDate(new Date()) })
    .expect(200);
  await http()
    .post(dropped.path + '/cancel')
    .set(officer)
    .send({ reason: 'Paper duplicate' })
    .expect(200);

  for (const [index, { id, path }] of [done, dropped].entries()) {
    const before = dataOf((await http().get(path).set(officer)).body) as {
      number: string;
    };
    const numberSeq = 9001 + index;
    const changed = await http()
      .post(path + '/number')
      .set(officer)
      .send({ numberSeq, confirmWarnings: ['JO_NUMBER_JUMP'] })
      .expect(200);
    const after = dataOf(changed.body) as Record<string, unknown>;
    const number = `JO-2026-${String(numberSeq)}`;
    expect(after).toMatchObject({
      number,
      status: index === 0 ? 'COMPLETED' : 'CANCELLED',
    });
    for (const field of ['approvedBy', 'approvedAt', 'completedAt'])
      expect(after[field]).toEqual((before as Record<string, unknown>)[field]);
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: id, action: 'job_order.number_changed' },
    });
    expect(entry.changes).toMatchObject({
      number: { from: before.number, to: number },
    });
  }
});
