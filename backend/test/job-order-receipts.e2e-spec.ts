import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf, errorOf } from './response-body.js';
import { http, prisma, sessionFor } from './stock-api-harness.js';

const orders = '/api/v1/job-orders';
type Session = Awaited<ReturnType<typeof sessionFor>>;

async function createOrder(
  actor: Session,
  extra: Record<string, unknown> = {},
) {
  const vehicle = await createCompanyVehicle(prisma);
  const result = await http()
    .post(orders)
    .set(actor)
    .send({
      vehicleId: vehicle.id,
      serviceType: 'REPAIR',
      dateRequested: '2026-11-15',
      complaint: 'Replace the worn brake pads',
      ...extra,
    })
    .expect(201);
  return {
    ...(dataOf(result.body) as { id: string; number: string }),
    vehicle,
  };
}

async function upload(actor: Session, category = 'JOB_ORDER_RECEIPT') {
  const bytes = await sharp({
    create: { width: 32, height: 32, channels: 3, background: 'white' },
  })
    .jpeg()
    .toBuffer();
  const result = await http()
    .post('/api/v1/files')
    .set(actor)
    .field('category', category)
    .attach('file', bytes, 'receipt.jpg')
    .expect(201);
  return (dataOf(result.body) as { id: string }).id;
}

it('attaches batches atomically and exposes only authorized downloads', async () => {
  const [officer, other, viewer, driver] = await Promise.all([
    sessionFor(),
    sessionFor(),
    sessionFor('VIEWER'),
    sessionFor('DRIVER'),
  ]);
  const { id } = await createOrder(officer);
  const path = orders + '/' + id;
  const receipts = path + '/receipts';
  const first = await upload(officer);
  const second = await upload(officer);
  const otherFile = await upload(other);
  const wrongCategory = await upload(officer, 'ODOMETER_PHOTO');

  await http().get(receipts).expect(401);
  await http().get(receipts).set(driver).expect(403);
  await http()
    .get(orders + '/' + randomUUID() + '/receipts')
    .set(officer)
    .expect(404);
  await http()
    .post(receipts)
    .set(viewer)
    .send({ fileIds: [first] })
    .expect(403);
  for (const fileIds of [
    [],
    [first, first],
    Array.from({ length: 11 }, () => randomUUID()),
  ]) {
    await http().post(receipts).set(officer).send({ fileIds }).expect(400);
  }
  for (const invalid of [otherFile, wrongCategory, randomUUID()]) {
    const result = await http()
      .post(receipts)
      .set(officer)
      .send({ fileIds: [first, invalid] })
      .expect(422);
    expect(errorOf(result.body).code).toBe('FILE_CATEGORY_MISMATCH');
  }
  const empty = await http().get(receipts).set(viewer).expect(200);
  expect(dataOf(empty.body)).toEqual([]);
  await http()
    .get('/api/v1/files/' + first)
    .set(viewer)
    .expect(404);
  const batch = await http()
    .post(receipts)
    .set(officer)
    .send({ fileIds: [first, second] })
    .expect(201);
  const rows = dataOf(batch.body) as Array<{
    id: string;
    file: { id: string; category: string };
  }>;
  expect(rows.map((row) => row.file.id)).toEqual([first, second]);
  expect(rows.every((row) => row.file.category === 'JOB_ORDER_RECEIPT')).toBe(
    true,
  );
  const listing = await http().get(receipts).set(viewer).expect(200);
  expect(dataOf(listing.body)).toEqual(expect.arrayContaining(rows));
  const detail = await http().get(path).set(officer).expect(200);
  const jobOrder = dataOf(detail.body) as {
    receiptCount: number;
    allowedActions: string[];
  };
  expect(jobOrder.receiptCount).toBe(2);
  expect(jobOrder.allowedActions).toEqual(
    expect.arrayContaining(['attachReceipt', 'removeReceipt']),
  );
  await http()
    .get('/api/v1/files/' + first)
    .set(viewer)
    .expect(200);
  await http()
    .get('/api/v1/files/' + first + '/thumbnail')
    .set(viewer)
    .expect(200);
  await http()
    .get('/api/v1/files/' + first)
    .set(driver)
    .expect(404);
  await http()
    .delete(receipts + '/' + randomUUID())
    .set(officer)
    .expect(404);
  await http()
    .delete(receipts + '/' + rows[0].id)
    .set(officer)
    .expect(204);
  await http()
    .get('/api/v1/files/' + first)
    .set(viewer)
    .expect(404);
  const history = await http()
    .get(path + '/history')
    .set(viewer)
    .expect(200);
  expect(dataOf(history.body)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ action: 'job_order.receipt_removed' }),
    ]),
  );
}, 20_000);

it('allows late receipts on completed orders and enforces final-state restrictions', async () => {
  const officer = await sessionFor();
  const { id } = await createOrder(officer);
  const path = orders + '/' + id + '/receipts';
  const first = await upload(officer);
  const attempts = await Promise.all([
    http()
      .post(path)
      .set(officer)
      .send({ fileIds: [first] }),
    http()
      .post(path)
      .set(officer)
      .send({ fileIds: [first] }),
  ]);
  expect(attempts.map(({ status }) => status).sort()).toEqual([201, 422]);
  const winner = attempts.find(({ status }) => status === 201);
  const [{ id: receiptId }] = dataOf(winner?.body) as Array<{ id: string }>;
  await prisma.jobOrder.update({
    where: { id },
    data: { status: 'COMPLETED' },
  });
  await http()
    .delete(path + '/' + receiptId)
    .set(officer)
    .expect(422);
  const late = await upload(officer);
  await http()
    .post(path)
    .set(officer)
    .send({ fileIds: [late] })
    .expect(201);
  await prisma.jobOrder.update({
    where: { id },
    data: { status: 'CANCELLED' },
  });
  await http()
    .delete(path + '/' + receiptId)
    .set(officer)
    .expect(422);
  const cancelled = await upload(officer);
  const result = await http()
    .post(path)
    .set(officer)
    .send({ fileIds: [cancelled] })
    .expect(422);
  expect(errorOf(result.body).code).toBe('JOB_ORDER_LOCKED');
});

it('counts non-cancelled vehicle job orders within inclusive requested dates', async () => {
  const officer = await sessionFor();
  const { vehicle } = await createOrder(officer, {
    dateRequested: '2026-11-01',
    otherCost: '0.20',
  });
  for (const [dateRequested, otherCost] of [
    ['2026-11-30', '0.10'],
    ['2026-12-01', '1.00'],
    ['2026-11-15', '9.00'],
  ]) {
    const order = await createOrder(officer, {
      vehicleId: vehicle.id,
      dateRequested,
      otherCost,
    });
    if (otherCost === '9.00')
      await prisma.jobOrder.update({
        where: { id: order.id },
        data: { status: 'CANCELLED' },
      });
  }
  await createOrder(officer, { otherCost: '8.00' });
  const result = await http()
    .get(
      '/api/v1/vehicles/' +
        vehicle.id +
        '/summary?from=2026-11-01&to=2026-11-30',
    )
    .set(officer)
    .expect(200);
  expect(dataOf(result.body)).toMatchObject({
    maintenance: {
      jobOrders: 2,
      totalCost: { amount: '0.30', currency: 'PHP' },
    },
    fuel: { entries: 0 },
  });
});

it('returns a multi-page A4 PDF with every material for a large order', async () => {
  const [officer, driver] = await Promise.all([
    sessionFor(),
    sessionFor('DRIVER'),
  ]);
  const { id } = await createOrder(officer, {
    complaint: 'Inspect and replace components. '.repeat(150),
    materials: Array.from({ length: 100 }, (_, index) => ({
      description: `Material ${String(index + 1)}`,
      quantity: '1',
      unit: 'ea',
      unitPrice: '2.00',
    })),
  });
  const path = orders + '/' + id + '/pdf';
  await http().get(path).expect(401);
  await http().get(path).set(driver).expect(403);
  await http()
    .get(orders + '/' + randomUUID() + '/pdf')
    .set(officer)
    .expect(404);
  const result = await http()
    .get(path)
    .set(officer)
    .expect('Content-Type', /application\/pdf/)
    .expect(200);
  const pdf = (result.body as Buffer).toString('latin1');
  expect(pdf).toMatch(/^%PDF-/);
  const pages = pdf.match(/\/Type \/Page\b/g) ?? [];
  expect(pages.length).toBeGreaterThan(1);
  expect(pdf.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g)).toHaveLength(
    pages.length,
  );
});

async function uploadFile(actor: Session, bytes: Buffer, name: string) {
  const result = await http()
    .post('/api/v1/files')
    .set(actor)
    .field('category', 'JOB_ORDER_RECEIPT')
    .attach('file', bytes, name)
    .expect(201);
  return (dataOf(result.body) as { id: string }).id;
}

async function receiptPdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let page = 0; page < pages; page++)
    doc
      .addPage([595.28, 841.89])
      .drawRectangle({ x: 40, y: 40, width: 100, height: 50 });
  return Buffer.from(
    await doc.save({ useObjectStreams: false, addDefaultPage: false }),
  );
}

async function printedPages(actor: Session, orderId: string) {
  const result = await http()
    .get(orders + '/' + orderId + '/pdf')
    .set(actor)
    .expect(200);
  return (await PDFDocument.load(result.body as Buffer)).getPageCount();
}

async function printWithReceipts(files: [Buffer, string][]) {
  const officer = await sessionFor();
  const { id } = await createOrder(officer);
  const before = await printedPages(officer, id);
  const fileIds = [];
  for (const [bytes, name] of files)
    fileIds.push(await uploadFile(officer, bytes, name));
  await http()
    .post(orders + '/' + id + '/receipts')
    .set(officer)
    .send({ fileIds })
    .expect(201);
  return { before, after: await printedPages(officer, id) };
}

it('prints JPG, PNG, and PDF receipts after the form', async () => {
  const image = sharp({
    create: { width: 40, height: 60, channels: 3, background: 'white' },
  });
  const { before, after } = await printWithReceipts([
    [await image.clone().jpeg().toBuffer(), 'photo.jpg'],
    [await receiptPdf(3), 'invoice.pdf'],
    [await image.clone().png().toBuffer(), 'scan.png'],
  ]);
  expect(after).toBe(before + 5);
});

it('prints a placeholder page for an unreadable receipt', async () => {
  const encrypted = Buffer.from(
    (await receiptPdf(1))
      .toString('latin1')
      .replace(
        'xref',
        '99 0 obj\n<< /Filter /Standard /V 1 /R 2 >>\nendobj\nxref',
      )
      .replace('trailer\n<<', 'trailer\n<<\n/Encrypt 99 0 R'),
    'latin1',
  );
  const { before, after } = await printWithReceipts([
    [encrypted, 'locked.pdf'],
    [await receiptPdf(0), 'empty.pdf'],
  ]);
  expect(after).toBe(before + 2);
});

it('prints a rotated phone photo and a long file name on one page each', async () => {
  const photo = await sharp({
    create: { width: 4000, height: 3000, channels: 3, background: 'white' },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const { before, after } = await printWithReceipts([
    [photo, 'phone.jpg'],
    [await receiptPdf(1), 'x'.repeat(251) + '.pdf'],
  ]);
  expect(after).toBe(before + 2);
});
