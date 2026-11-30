import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { dataOf } from './response-body.js';
import { http, sessionFor } from './stock-api-harness.js';

const parts = '/api/v1/spare-parts';
const input = {
  unit: 'LITER',
  source: 'PURCHASED',
  condition: 'NEW',
  minimumStock: '1.25',
};

it('generates unique codes on parallel creates and starts at zero stock', async () => {
  const session = await sessionFor();
  const records = await Promise.all(
    Array.from({ length: 3 }, () =>
      http()
        .post(parts)
        .set(session)
        .send({ ...input, name: randomUUID() })
        .expect(201),
    ),
  );
  const codes = records.map((response) => {
    const part = dataOf(response.body) as { code: string };
    expect(part).toMatchObject({
      currentStock: '0.00',
      minimumStock: '1.25',
      isLowStock: true,
    });
    expect(part.code).toMatch(/^SP-\d{5,}$/);
    return part.code;
  });
  expect(new Set(codes).size).toBe(3);
});

it('rejects direct stock edits and malformed or unknown part IDs', async () => {
  const session = await sessionFor();
  const unknown = parts + '/' + randomUUID();
  await http()
    .post(parts)
    .set(session)
    .send({ ...input, name: 'Test part', currentStock: '3.00' })
    .expect(400);
  await http()
    .get(parts + '/bad-id')
    .set(session)
    .expect(400);
  await http().get(unknown).set(session).expect(404);
  await http()
    .get(unknown + '/history')
    .set(session)
    .expect(404);
  await http()
    .patch(unknown)
    .set(session)
    .send({ name: 'Updated' })
    .expect(404);
});

it('updates catalog fields, preserves stock, and exposes audited history', async () => {
  const session = await sessionFor('ADMIN');
  const name = randomUUID();
  const created = await http()
    .post(parts)
    .set(session)
    .send({ ...input, name })
    .expect(201);
  const { id } = dataOf(created.body) as { id: string };
  const updated = await http()
    .patch(parts + '/' + id)
    .set(session)
    .send({ name: name + ' updated', isActive: false })
    .expect(200);
  expect(dataOf(updated.body)).toMatchObject({
    id,
    name: name + ' updated',
    currentStock: '0.00',
    isActive: false,
  });
  const listed = await http()
    .get(parts)
    .set(session)
    .query({ q: name, lowStock: 'true', isActive: 'false' })
    .expect(200);
  expect(dataOf(listed.body)).toEqual([dataOf(updated.body)]);
  const history = await http()
    .get(parts + '/' + id + '/history')
    .set(session)
    .expect(200);
  expect(
    (dataOf(history.body) as { action: string }[]).map(({ action }) => action),
  ).toEqual(['spare_part.updated', 'spare_part.created']);
});

it('enforces access on all five catalog operations', async () => {
  const id = randomUUID();
  const record = parts + '/' + id;
  const operations = [
    () => http().get(parts),
    () => http().get(record),
    () => http().get(record + '/history'),
    () =>
      http()
        .post(parts)
        .send({ ...input, name: 'Forbidden part' }),
    () => http().patch(record).send({ name: 'Forbidden edit' }),
  ];
  const fleet = await sessionFor('FLEET_OFFICER');
  const viewer = await sessionFor('VIEWER');
  for (const [index, attempt] of operations.entries()) {
    await attempt().expect(401);
    await attempt().set(fleet).expect(403);
    await attempt().set(viewer).expect([200, 404, 404, 403, 403][index]);
  }
});
