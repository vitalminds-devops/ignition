import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import type { FileStorage } from '#src/files/file-storage.js';
import { Prisma } from '#src/generated/prisma/client.js';
import { prepareReceipt, readReceipt, toPrintData } from './job-order-print.js';
import type { PrintOrder } from './job-order-print.js';

const meta = {
  fileName: 'receipt',
  uploadedBy: 'Maria Santos',
  uploadedOn: '2026-12-06',
};

async function pdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let page = 0; page < pages; page++)
    doc
      .addPage([595.28, 841.89])
      .drawRectangle({ x: 40, y: 40, width: 100, height: 50 });
  // pdf-lib adds a blank page to an empty document unless told not to.
  return Buffer.from(
    await doc.save({ useObjectStreams: false, addDefaultPage: false }),
  );
}

it('turns a rotated phone photo upright and shrinks it to fit', async () => {
  const photo = await sharp({
    create: { width: 4000, height: 3000, channels: 3, background: 'white' },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const receipt = await prepareReceipt(meta, 'image/jpeg', photo);
  expect(receipt).toMatchObject({ kind: 'image', pageCount: 1 });
  const image = Buffer.from(
    (receipt.image ?? '').replace('data:image/jpeg;base64,', ''),
    'base64',
  );
  expect(receipt.imageSize).toEqual({ width: 1500, height: 2000 });
  expect(await sharp(image).metadata()).toMatchObject({
    format: 'jpeg',
    width: 1500,
    height: 2000,
  });
});

it('prints a PNG receipt as an image', async () => {
  const png = await sharp({
    create: { width: 40, height: 60, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  expect(await prepareReceipt(meta, 'image/png', png)).toMatchObject({
    kind: 'image',
    pageCount: 1,
  });
});

it('counts the pages of a PDF receipt', async () => {
  const receipt = await prepareReceipt(meta, 'application/pdf', await pdf(3));
  expect(receipt).toMatchObject({ kind: 'pdf', pageCount: 3 });
  expect(receipt.pdf).toBeInstanceOf(Uint8Array);
});

it('marks an encrypted PDF receipt unreadable', async () => {
  const encrypted = Buffer.from(
    (await pdf(1))
      .toString('latin1')
      .replace(
        'xref',
        '99 0 obj\n<< /Filter /Standard /V 1 /R 2 >>\nendobj\nxref',
      )
      .replace('trailer\n<<', 'trailer\n<<\n/Encrypt 99 0 R'),
    'latin1',
  );
  expect(
    await prepareReceipt(meta, 'application/pdf', encrypted),
  ).toMatchObject({ kind: 'unreadable', pageCount: 1 });
});

it('marks a PDF receipt with no pages unreadable', async () => {
  expect(
    await prepareReceipt(meta, 'application/pdf', await pdf(0)),
  ).toMatchObject({ kind: 'unreadable', pageCount: 1 });
});

it('marks a damaged receipt unreadable', async () => {
  const damaged = Buffer.from('%PDF-1.4\nnot really a pdf');
  expect(await prepareReceipt(meta, 'application/pdf', damaged)).toMatchObject({
    kind: 'unreadable',
    pageCount: 1,
  });
  expect(
    await prepareReceipt(meta, 'image/jpeg', Buffer.from('not an image')),
  ).toMatchObject({ kind: 'unreadable', pageCount: 1 });
});

it('marks a PDF receipt whose pages have no content unreadable', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595.28, 841.89]);
  const bytes = Buffer.from(await doc.save());
  expect(await prepareReceipt(meta, 'application/pdf', bytes)).toMatchObject({
    kind: 'unreadable',
    pageCount: 1,
  });
});

const person = (firstName: string) => ({
  firstName,
  middleName: null,
  lastName: 'Santos',
});

function printOrder(overrides: Partial<PrintOrder> = {}): PrintOrder {
  const decimal = (value: string) => new Prisma.Decimal(value);
  return {
    id: 'order-1',
    number: 'JO-2026-0137',
    status: 'COMPLETED',
    serviceType: 'REPAIR',
    dateRequested: new Date('2026-12-02T00:00:00.000Z'),
    dateStarted: null,
    dateCompleted: null,
    odometer: null,
    complaint: 'Noise',
    diagnosis: null,
    workDescription: null,
    remarks: null,
    returnNote: null,
    holdReason: null,
    cancelReason: null,
    materialsCost: decimal('0'),
    otherCost: decimal('0'),
    totalCost: decimal('0'),
    vehicle: {
      plateNumber: 'NBX 4821',
      brand: 'Toyota',
      model: 'Hilux',
      ownership: 'COMPANY',
      category: null,
      company: null,
    },
    driver: null,
    mechanic: null,
    createdBy: { ...person('Creator'), jobTitle: null, role: 'ADMIN' },
    submittedBy: null,
    approvedBy: null,
    completedBy: null,
    materials: [],
    events: [],
    receipts: [],
    ...overrides,
  } as unknown as PrintOrder;
}

const context = {
  appOrigin: 'https://ignition.example.com',
  printedBy: 'Ana Cruz',
  now: new Date('2026-12-23T02:42:00.000Z'),
};

it('uses the job title as the designation, else the role', () => {
  const data = toPrintData(
    printOrder({
      submittedBy: {
        ...person('Maria'),
        jobTitle: '  ',
        role: 'FLEET_OFFICER',
      },
      approvedBy: {
        ...person('Ramon'),
        jobTitle: 'Fleet Manager',
        role: 'ADMIN',
      },
    }),
    context,
  );
  expect(data.signatories.requestedBy).toEqual({
    name: 'Maria Santos',
    designation: 'Fleet Officer',
  });
  expect(data.signatories.approvedBy?.designation).toBe('Fleet Manager');
  expect(data.approval).toBe('Approved · Ramon Santos');
});

it('falls back to the creator as the requester before submission', () => {
  const data = toPrintData(printOrder({ status: 'DRAFT' }), context);
  expect(data.signatories.requestedBy).toEqual({
    name: 'Creator Santos',
    designation: 'Admin',
  });
  expect(data.approval).toBe('Not approved');
  expect(data.stamp).toEqual({ label: 'Draft', date: '2026-12-02' });
});

it('dates the stamp and the print time in Asia/Manila', () => {
  const data = toPrintData(
    printOrder({
      events: [{ createdAt: new Date('2026-12-22T16:30:00.000Z') }],
    }),
    context,
  );
  expect(data.stamp).toEqual({ label: 'Completed', date: '2026-12-23' });
  expect(data.printedAt).toBe('2026-12-23 10:42');
  expect(data.qrUrl).toBe('https://ignition.example.com/job-orders/order-1');
});

const receiptRow = {
  createdAt: new Date('2026-12-05T17:00:00.000Z'),
  file: {
    originalName: 'scan.jpg',
    mimeType: 'image/jpeg',
    storageKey: 'receipts/scan.jpg',
  },
  uploadedBy: person('Maria'),
};

function storage(open: FileStorage['open']): FileStorage {
  return {
    open,
    check: () => Promise.resolve(),
    write: () => Promise.resolve(),
    remove: () => Promise.resolve(),
  };
}

it('prints a placeholder when storage fails to read a receipt', async () => {
  const failing = storage(() => Promise.reject(new Error('EIO')));
  expect(await readReceipt(failing, receiptRow)).toMatchObject({
    kind: 'unreadable',
    fileName: 'scan.jpg',
    uploadedOn: '2026-12-06',
  });
  const missing = storage(() => Promise.resolve(undefined));
  expect(await readReceipt(missing, receiptRow)).toMatchObject({
    kind: 'unreadable',
  });
});
