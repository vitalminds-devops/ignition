import { PDFDocument, PDFName } from 'pdf-lib';
import type { PDFPage } from 'pdf-lib';
import pdfMake from 'pdfmake';
import { expect, it } from 'vitest';
import {
  buildJobOrderDocument,
  measureLayout,
  placeReceiptImage,
  RECEIPT_FRAME,
  stampFontSize,
  stampStyle,
  pageSubtotals,
  renderJobOrderPdf,
} from './job-order-pdf.js';
import type { PrintData, PrintReceipt } from './job-order-print.js';

const officer = { name: 'Maria Santos', designation: 'Motorpool Supervisor' };

function printData(overrides: Partial<PrintData> = {}): PrintData {
  return {
    id: '3f2a9c1e-0000-4000-8000-000000000137',
    number: 'JO-2026-0137',
    status: 'COMPLETED',
    serviceType: 'REPAIR',
    dateRequested: '2026-12-02',
    dateStarted: '2026-12-03',
    dateCompleted: '2026-12-09',
    odometer: '84215.0',
    complaint: 'Grinding noise when braking',
    diagnosis: 'Pads worn',
    workDescription: 'Replace pads',
    remarks: null,
    approval: 'Approved · Ramon Reyes',
    driverName: 'Juan Dela Cruz',
    mechanicName: 'Pedro Villanueva',
    vehicle: {
      plateNumber: 'NBX 4821',
      brand: 'Toyota',
      model: 'Hilux',
      ownership: 'Company',
      category: 'Pickup',
      company: 'Sample Vehicle Co.',
    },
    materials: [
      {
        lineNo: 1,
        partCode: 'SP-00112',
        description: 'Front brake pad set',
        remarks: 'Bought from the Calapan supplier',
        quantity: '1.00',
        unit: 'Set',
        unitPrice: '2850.00',
        lineTotal: '2850.00',
      },
      {
        lineNo: 2,
        partCode: null,
        description: 'Shop rag',
        remarks: null,
        quantity: '5.00',
        unit: 'Pieces',
        unitPrice: '25.00',
        lineTotal: '125.00',
      },
    ],
    costs: { materials: '41460.50', other: '3500.00', total: '44960.50' },
    notes: { returned: null, onHold: null, cancelled: null },
    signatories: {
      requestedBy: officer,
      approvedBy: { name: 'Ramon Reyes', designation: 'Admin' },
      completedBy: officer,
      receivedBy: { name: 'Juan Dela Cruz', designation: 'Driver' },
    },
    stamp: { label: 'Completed', date: '2026-12-09' },
    qrUrl: 'https://ignition.example.com/job-orders/3f2a9c1e',
    printedBy: 'Ana Cruz',
    printedAt: '2026-12-23 10:42',
    receipts: [],
    ...overrides,
  };
}

function receipt(fileName: string): PrintReceipt {
  return {
    fileName,
    uploadedBy: 'Maria Santos',
    uploadedOn: '2026-12-06',
    kind: 'unreadable',
    pageCount: 1,
  };
}

function nodes(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (value === null || typeof value !== 'object') return [];
  const node = value as Record<string, unknown>;
  return [node, ...Object.values(node).flatMap(nodes)];
}

function text(data: PrintData) {
  return JSON.stringify(buildJobOrderDocument(data));
}

function materialsTable(data: PrintData) {
  const table = nodes(buildJobOrderDocument(data).content).find(
    (node) =>
      (node.table as { widths?: unknown[] } | undefined)?.widths?.length === 8,
  );
  return (table?.table as { body: unknown[][] }).body;
}

it('prints the header, signature labels, and the total in words', () => {
  const output = text(printData());
  for (const expected of [
    'JO-2026-0137',
    'MyFi Network Inc.',
    'VRA Bldg., Roxas Drive corner Gumamela Street,',
    'Brgy. Lumang Bayan, Calapan City, Oriental Mindoro',
    'REQUESTED BY',
    'APPROVED BY',
    'COMPLETED BY',
    'NOTED BY',
    'RECEIVED BY',
    'Forty-four thousand nine hundred sixty pesos and fifty centavos only',
  ])
    expect(output).toContain(expected);
});

it('links the QR code to the job order page', () => {
  const qr = nodes(buildJobOrderDocument(printData()).content).find(
    (node) => 'qr' in node,
  );
  expect(qr?.qr).toBe('https://ignition.example.com/job-orders/3f2a9c1e');
});

it('prints dashes for a typed material line without remarks', () => {
  // Rows: section title, column headings, then the material lines.
  const row = materialsTable(printData())[3];
  expect(JSON.stringify(row[1])).toContain('—');
  expect(JSON.stringify(row[3])).toContain('—');
  expect(JSON.stringify(row[2])).toContain('Shop rag');
});

it('keeps every signature line when nobody approved or completed', () => {
  const data = printData({
    status: 'DRAFT',
    approval: 'Not approved',
    signatories: {
      requestedBy: officer,
      approvedBy: null,
      completedBy: null,
      receivedBy: null,
    },
  });
  const output = text(data);
  for (const label of [
    'REQUESTED BY',
    'APPROVED BY',
    'COMPLETED BY',
    'NOTED BY',
    'RECEIVED BY',
  ])
    expect(output).toContain(label);
  expect(output).not.toContain('Ramon Reyes');
  expect(output.match(/Date: _+/g)).toHaveLength(5);
});

it('prints notes only when the job order has them', () => {
  expect(text(printData())).not.toContain('NOTES');
  const cancelled = text(
    printData({
      notes: { returned: null, onHold: null, cancelled: 'Vehicle sold' },
    }),
  );
  expect(cancelled).toContain('NOTES');
  expect(cancelled).toContain('Vehicle sold');
});

it('shows the page number, print time, and printer in the footer', () => {
  const doc = buildJobOrderDocument(printData());
  const footer = doc.footer as (page: number, count: number) => unknown;
  const output = JSON.stringify(footer(2, 5));
  expect(output).toContain('Page 2 of 5');
  expect(output).toContain('2026-12-23 10:42 (Asia/Manila)');
  expect(output).toContain('Ana Cruz');
});

it('starts each receipt on a new page without listing them on the form', () => {
  const data = printData({
    receipts: [receipt('a.jpg'), receipt('b.pdf'), receipt('c.png')],
  });
  const all = nodes(buildJobOrderDocument(data).content);
  expect(JSON.stringify(all)).not.toContain('RECEIPTS ·');
  expect(all.filter((node) => 'pageReference' in node)).toHaveLength(0);
  const headings = all.filter((node) => node.pageBreak === 'before');
  expect(headings).toHaveLength(3);
  expect(JSON.stringify(headings[0])).toContain('RECEIPT 1 OF 3');
});

function pageCount(pdf: Buffer): number {
  return pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;
}

it('runs a long job order onto more A4 pages instead of cutting it off', async () => {
  const materials = Array.from({ length: 100 }, (_, index) => ({
    lineNo: index + 1,
    partCode: null,
    description: `Material ${String(index + 1)}`,
    remarks: null,
    quantity: '1.00',
    unit: 'ea',
    unitPrice: '2.00',
    lineTotal: '2.00',
  }));
  const pdf = await renderJobOrderPdf(
    printData({
      complaint: 'Inspect and replace components. '.repeat(150),
      materials,
    }),
  );
  const pages = pageCount(pdf);
  expect(pages).toBeGreaterThan(1);
  expect(
    pdf.toString('latin1').match(/\/MediaBox \[0 0 595\.28 841\.89\]/g),
  ).toHaveLength(pages);
});

const threeLines = printData()
  .materials.slice(0, 1)
  .flatMap((line) =>
    [
      ['1', '10.00'],
      ['2', '2.50'],
      ['3', '1.00'],
    ].map(([lineNo, lineTotal]) => ({
      ...line,
      lineNo: Number(lineNo),
      lineTotal,
    })),
  );

it('subtotals each page the materials table continues from', () => {
  const rowPages = new Map([
    [1, 1],
    [2, 1],
    [3, 2],
  ]);
  expect(pageSubtotals(rowPages, threeLines)).toEqual(new Map([[1, '12.50']]));
});

it('prints the page subtotal in the footer', () => {
  const rowPages = new Map([
    [1, 1],
    [2, 1],
    [3, 2],
  ]);
  const doc = buildJobOrderDocument(printData({ materials: threeLines }), {
    rowPages,
    signatureSlack: 0,
  });
  const footer = doc.footer as (page: number, count: number) => unknown;
  const output = JSON.stringify(footer(1, 3));
  expect(output).toContain('Subtotal this page ');
  expect(output).toContain('PHP 12.50');
  expect(output).toContain(' · continued on page 2');
  expect(JSON.stringify(footer(2, 3))).not.toContain('Subtotal');
});

it('records the page of every material row in a real layout', async () => {
  const materials = Array.from({ length: 100 }, (_, index) => ({
    ...threeLines[0],
    lineNo: index + 1,
  }));
  const { rowPages } = await measureLayout(printData({ materials }));
  expect(rowPages.size).toBe(100);
  expect(rowPages.get(1)).toBe(1);
  expect(Math.max(...rowPages.values())).toBeGreaterThan(1);
});

async function blankPdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let page = 0; page < pages; page++)
    doc
      .addPage([595.28, 841.89])
      .drawRectangle({ x: 40, y: 40, width: 100, height: 50 });
  return doc.save();
}

function hasXObject(page: PDFPage): boolean {
  const resources = page.node.Resources();
  return Boolean(resources?.lookup(PDFName.of('XObject')));
}

it('appends receipt pages and embeds each PDF receipt page in its frame', async () => {
  const others = [
    receipt('locked.pdf'),
    { ...receipt('x'.repeat(251) + '.pdf'), kind: 'unreadable' as const },
  ];
  // Same form and receipt list, with the 3-page PDF swapped for a 1-page placeholder.
  const baseline = await PDFDocument.load(
    await renderJobOrderPdf(
      printData({ receipts: [receipt('scan.pdf'), ...others] }),
    ),
  );
  const pdfBytes = await blankPdf(3);
  const output = await PDFDocument.load(
    await renderJobOrderPdf(
      printData({
        receipts: [
          { ...receipt('scan.pdf'), kind: 'pdf', pdf: pdfBytes, pageCount: 3 },
          ...others,
        ],
      }),
    ),
  );
  const pages = output.getPages();
  expect(pages).toHaveLength(baseline.getPageCount() + 2);
  const receiptPages = pages.slice(-5);
  expect(receiptPages.slice(0, 3).every(hasXObject)).toBe(true);
  expect(receiptPages.slice(3).some(hasXObject)).toBe(false);
});

it('lays out row pages without rendering the receipts', async () => {
  const broken = {
    ...receipt('scan.jpg'),
    kind: 'image' as const,
    image: 'data:image/jpeg;base64,AAAA',
  };
  const { rowPages } = await measureLayout(printData({ receipts: [broken] }));
  expect(rowPages.get(1)).toBe(1);
});

it('keeps a long receipt heading above the receipt frame', async () => {
  const data = printData({
    receipts: [
      {
        ...receipt('x'.repeat(251) + '.pdf'),
        uploadedBy: 'Maria Concepcion Villanueva-Dela Cruz Santos Reyes',
      },
    ],
  });
  let metaTop: number | undefined;
  await pdfMake
    .createPdf({
      ...buildJobOrderDocument(data),
      pageBreakBefore: (node) => {
        if (node.id === 'receipt-meta-1') metaTop = node.startPosition.top;
        return false;
      },
    })
    .getBuffer();
  const lineHeight = 12;
  expect(metaTop).toBeDefined();
  expect((metaTop ?? Infinity) + lineHeight).toBeLessThanOrEqual(
    RECEIPT_FRAME.y,
  );
});

it('formats the odometer and quantities like the job order form', () => {
  const output = text(printData());
  expect(output).toContain('84,215 km');
  const rows = materialsTable(
    printData({
      materials: [
        { ...printData().materials[0], quantity: '2.50' },
        printData().materials[1],
      ],
    }),
  );
  expect(JSON.stringify(rows[2][4])).toContain('"2.50"');
  expect(JSON.stringify(rows[3][4])).toContain('"5"');
});

it('draws the status stamp as an angled SVG', () => {
  const svg = nodes(buildJobOrderDocument(printData()).content).find(
    (node) => typeof node.svg === 'string' && node.svg.includes('rotate('),
  );
  expect(svg?.svg).toContain('COMPLETED');
  expect(svg?.svg).toContain('2026-12-09');
  expect(svg?.svg).toContain('rotate(');
});

it('counts the material lines in the cost summary', () => {
  expect(text(printData())).toContain('Materials (2 lines)');
});

it('sets the JO number and part codes in Roboto Mono', () => {
  const all = nodes(buildJobOrderDocument(printData()).content);
  const number = all.find((node) => node.text === 'JO-2026-0137');
  expect(number?.font).toBe('RobotoMono');
  const partCode = all.find((node) => node.text === 'SP-00112');
  expect(partCode?.font).toBe('RobotoMono');
});

it('draws the accent bar at the top of every page', () => {
  const doc = buildJobOrderDocument(printData());
  const background = doc.background as (page: number) => unknown;
  expect(JSON.stringify(background(3))).toContain('#1F4F8F');
});

it('centers an image receipt in its grey frame', () => {
  const data = printData({
    receipts: [
      {
        ...receipt('scan.jpg'),
        kind: 'image',
        image: 'data:image/jpeg;base64,AAAA',
        imageSize: { width: 1500, height: 2000 },
      },
    ],
  });
  const image = nodes(buildJobOrderDocument(data).content).find(
    (node) => 'image' in node,
  );
  const placed = placeReceiptImage({ width: 1500, height: 2000 });
  expect(image?.width).toBeCloseTo(placed.width);
  expect(image?.absolutePosition).toEqual({ x: placed.x, y: placed.y });
});

it('fits a receipt image inside the frame with padding, centered', () => {
  const placed = placeReceiptImage({ width: 1500, height: 2000 });
  const padding = 12;
  expect(placed.height).toBeCloseTo(RECEIPT_FRAME.height - 2 * padding);
  expect(placed.x - RECEIPT_FRAME.x).toBeCloseTo(
    RECEIPT_FRAME.x + RECEIPT_FRAME.width - (placed.x + placed.width),
  );
  expect(placed.x).toBeGreaterThanOrEqual(RECEIPT_FRAME.x + padding);
});

it('labels each page of a PDF receipt, even a single page', () => {
  const data = printData({
    receipts: [{ ...receipt('invoice.pdf'), kind: 'pdf', pageCount: 1 }],
  });
  expect(text(data)).toContain(
    'Uploaded 2026-12-06 by Maria Santos · page 1 of 1',
  );
});

const PAGE_BOTTOM = 841.89 - 56;

async function signaturesEnd(data: PrintData, slack: number) {
  let end: { top: number; page: number } | undefined;
  let pages = 0;
  await pdfMake
    .createPdf({
      ...buildJobOrderDocument(data, {
        rowPages: new Map(),
        signatureSlack: slack,
      }),
      pageBreakBefore: (node) => {
        if (node.id === 'signatures-end')
          end = {
            top: node.startPosition.top,
            page: node.startPosition.pageNumber,
          };
        pages = Math.max(pages, node.startPosition.pageNumber);
        return false;
      },
    })
    .getBuffer();
  return { end, pages };
}

it('measures the free space below the signatures', async () => {
  const { signatureSlack } = await measureLayout(printData());
  const before = await signaturesEnd(printData(), 0);
  expect(signatureSlack).toBeGreaterThan(100);
  expect((before.end?.top ?? 0) + signatureSlack).toBeLessThanOrEqual(
    PAGE_BOTTOM,
  );
});

it('pins the signatures to the bottom of the page without adding a page', async () => {
  const data = printData();
  const { signatureSlack } = await measureLayout(data);
  const before = await signaturesEnd(data, 0);
  const after = await signaturesEnd(data, signatureSlack);
  expect(after.end?.page).toBe(before.end?.page);
  expect(after.pages).toBe(before.pages);
  expect(after.end?.top ?? 0).toBeGreaterThan(PAGE_BOTTOM - 12);
});

it('centers the date line under each signature', () => {
  const dates = nodes(buildJobOrderDocument(printData()).content).filter(
    (node) => typeof node.text === 'string' && node.text.startsWith('Date:'),
  );
  expect(dates).toHaveLength(5);
  expect(dates.every((node) => node.alignment === 'center')).toBe(true);
});

it('places the stamp the same way every time for one job order', () => {
  expect(stampStyle('order-a')).toEqual(stampStyle('order-a'));
  expect(stampStyle('order-a')).not.toEqual(stampStyle('order-b'));
});

it('keeps every stamp tilt and offset over the Noted by column', () => {
  const ids = Array.from(
    { length: 200 },
    (_, index) => `order-${String(index)}`,
  );
  for (const style of ids.map(stampStyle)) {
    expect(style.angle).toBeGreaterThanOrEqual(-12);
    expect(style.angle).toBeLessThanOrEqual(-4);
    expect(style.x).toBeGreaterThanOrEqual(289);
    expect(style.x).toBeLessThanOrEqual(309);
    expect(style.y).toBeGreaterThanOrEqual(-28);
    expect(style.y).toBeLessThanOrEqual(-20);
    expect(style.opacity).toBeGreaterThanOrEqual(0.75);
    expect(style.opacity).toBeLessThanOrEqual(0.9);
  }
  const angles = new Set(ids.map((id) => stampStyle(id).angle.toFixed(1)));
  expect(angles.size).toBeGreaterThan(20);
});

it('draws the stamp with a worn double border', () => {
  const svg = nodes(buildJobOrderDocument(printData()).content).find(
    (node) => typeof node.svg === 'string' && node.svg.includes('rotate('),
  )?.svg as string;
  const style = stampStyle(printData().id);
  expect(svg).toContain(`rotate(${style.angle.toFixed(2)}`);
  expect(svg.match(/<rect /g)).toHaveLength(2);
  expect(svg.match(/<circle /g)?.length).toBe(style.speckles.length);
  expect(style.speckles.length).toBeGreaterThan(0);
});

it('shrinks long status labels to fit inside the stamp', () => {
  expect(stampFontSize('DRAFT')).toBe(14);
  // Roboto caps run about 0.68 em wide, plus 2 pt letter spacing, inside a 104 pt border.
  for (const label of ['FOR APPROVAL', 'IN PROGRESS', 'COMPLETED', 'CANCELLED'])
    expect(
      label.length * (stampFontSize(label) * 0.68 + 2),
    ).toBeLessThanOrEqual(104);
});

it('draws the MyFi logo in the first-page header', () => {
  const svgs = nodes(buildJobOrderDocument(printData()).content)
    .map((node) => node.svg)
    .filter((svg): svg is string => typeof svg === 'string');
  const logo = svgs.find((svg) =>
    svg.includes('<title>MyFi Network Inc.</title>'),
  );
  expect(logo).toBeDefined();
  expect(logo).not.toContain('<rect');
});

it('names the company in the header of later pages', () => {
  const doc = buildJobOrderDocument(printData());
  const header = doc.header as (page: number) => unknown;
  expect(JSON.stringify(header(2))).toContain('MyFi Network Inc.');
  expect(header(1)).toBeNull();
});

it('stamps the signature block, not the header', () => {
  const content = buildJobOrderDocument(printData()).content as unknown[];
  expect(JSON.stringify(content[0])).not.toContain('rotate(');
  const block = nodes(content).find((node) => node.unbreakable === true);
  const stamp = nodes(block).find(
    (node) => typeof node.svg === 'string' && node.svg.includes('rotate('),
  );
  expect(stamp?.relativePosition).toBeDefined();
  expect(stamp?.absolutePosition).toBeUndefined();
});
