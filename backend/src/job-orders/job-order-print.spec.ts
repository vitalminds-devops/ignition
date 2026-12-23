import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { prepareReceipt } from './job-order-print.js';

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
