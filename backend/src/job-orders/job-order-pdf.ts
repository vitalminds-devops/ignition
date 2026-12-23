import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import pdfMake from 'pdfmake';
import type { Content, TableCell, TableLayout } from 'pdfmake';
import { Prisma } from '#src/generated/prisma/client.js';
import { amountInWords } from './amount-in-words.js';
import type {
  PrintData,
  PrintReceipt,
  PrintSignatory,
} from './job-order-print.js';

const require = createRequire(import.meta.url);
const fonts = join(
  dirname(require.resolve('pdfmake/package.json')),
  'fonts',
  'Roboto',
);
// The document only embeds the bundled fonts; never fetch URLs or read other files.
pdfMake.setUrlAccessPolicy(() => false);
pdfMake.setLocalAccessPolicy((path) => path.startsWith(fonts));
pdfMake.addFonts({
  Roboto: {
    normal: join(fonts, 'Roboto-Regular.ttf'),
    bold: join(fonts, 'Roboto-Medium.ttf'),
  },
});

type DocumentDefinition = Parameters<typeof pdfMake.createPdf>[0];

// Placeholders until the company supplies its details (PRD open question).
const COMPANY_NAME = '[Company name]';
const COMPANY_ADDRESS = '[Company address]';

const PAGE_MARGINS: [number, number, number, number] = [40, 64, 40, 56];
const MAX_HEADING_FILE_NAME = 80;
/** Where a PDF receipt page goes, in points from the page's top-left corner. */
export const RECEIPT_FRAME = { x: 40, y: 124, width: 515.28, height: 652 };

const INK = '#14191B';
const MUTED = '#626B6F';
const HAIR = '#D3D8D9';
const FILL = '#F1F3F3';
const ZEBRA = '#F7F8F8';
const ACCENT = '#1F4F8F';
const DASH = '—';

const STAMP_COLORS: Partial<Record<PrintData['status'], string>> = {
  COMPLETED: '#0B6B35',
  CANCELLED: '#B42318',
};

const gridLayout: TableLayout = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => HAIR,
  vLineColor: () => HAIR,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};
const materialsLayout: TableLayout = {
  ...gridLayout,
  vLineWidth: () => 0,
  fillColor: (row: number) => (row === 0 ? FILL : row % 2 === 0 ? ZEBRA : null),
};

function peso(amount: string): string {
  const [whole, cents = '00'] = amount.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents;
}

function shorten(value: string, limit: number): string {
  const chars = Array.from(value);
  return chars.length <= limit
    ? value
    : chars.slice(0, limit - 1).join('') + '…';
}

function section(title: string): Content {
  return { text: title.toUpperCase(), style: 'section' };
}

function field(label: string, value: string | null): TableCell {
  return {
    stack: [
      { text: label.toUpperCase(), style: 'label' },
      { text: value ?? DASH, bold: true },
    ],
  };
}

function firstPageHeader(data: PrintData): Content {
  const stampColor = STAMP_COLORS[data.status] ?? ACCENT;
  return {
    stack: [
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: COMPANY_NAME, fontSize: 14, bold: true },
              { text: COMPANY_ADDRESS, color: MUTED },
            ],
          },
          {
            width: 'auto',
            alignment: 'right',
            stack: [
              {
                text: 'JOB ORDER',
                color: ACCENT,
                bold: true,
                characterSpacing: 2,
              },
              { text: data.number, fontSize: 16, bold: true },
              {
                text: `${data.serviceType === 'REPAIR' ? 'Repair' : 'Maintenance'} · requested ${data.dateRequested}`,
                color: MUTED,
              },
              {
                margin: [0, 4, 0, 0],
                table: {
                  body: [
                    [
                      {
                        text: `${data.stamp.label.toUpperCase()} · ${data.stamp.date}`,
                        color: stampColor,
                        bold: true,
                      },
                    ],
                  ],
                },
                layout: {
                  hLineColor: () => stampColor,
                  vLineColor: () => stampColor,
                },
              },
            ],
          },
          {
            width: 72,
            stack: [
              { qr: data.qrUrl, fit: 64, alignment: 'right' },
              {
                text: 'SCAN TO VERIFY',
                fontSize: 6,
                color: MUTED,
                alignment: 'right',
              },
            ],
          },
        ],
        columnGap: 12,
      },
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 6,
            x2: 515.28,
            y2: 6,
            lineWidth: 1,
            lineColor: INK,
          },
        ],
        margin: [0, 0, 0, 4],
      },
    ],
  };
}

function detailsGrid(data: PrintData): Content {
  const { vehicle } = data;
  return {
    table: {
      widths: ['*', '*', '*', '*'],
      body: [
        [
          field(
            'Service type',
            data.serviceType === 'REPAIR' ? 'Repair' : 'Maintenance',
          ),
          field('Date requested', data.dateRequested),
          field('Odometer', data.odometer ? `${data.odometer} km` : null),
          field('Approval', data.approval),
        ],
        [
          field('Plate number', vehicle.plateNumber),
          field('Brand / model', `${vehicle.brand} ${vehicle.model}`),
          field('Category', vehicle.category),
          field(
            'Ownership · company',
            [vehicle.ownership, vehicle.company ?? DASH].join(' · '),
          ),
        ],
        [
          field('Driver', data.driverName),
          field('Mechanic', data.mechanicName),
          field('Started', data.dateStarted),
          field('Completed', data.dateCompleted),
        ],
      ],
    },
    layout: gridLayout,
  };
}

function textRows(rows: [string, string | null][]): Content {
  return {
    table: {
      widths: [84, '*'],
      body: rows.map(([label, value]) => [
        { text: label.toUpperCase(), style: 'label', margin: [0, 2, 0, 0] },
        { text: value ?? DASH },
      ]),
    },
    layout: gridLayout,
  };
}

function materialsTable(data: PrintData): Content {
  if (data.materials.length === 0) return { text: 'No materials recorded.' };
  const header = [
    '#',
    'Part code',
    'Material',
    'Remarks',
    'Qty',
    'Unit',
    'Unit price',
    'Amount',
  ].map((text, index) => ({
    text: text.toUpperCase(),
    style: 'label',
    alignment:
      index === 4 || index >= 6 ? ('right' as const) : ('left' as const),
  }));
  const rows = data.materials.map((line): TableCell[] => [
    {
      text: String(line.lineNo),
      color: MUTED,
      id: `mat-${String(line.lineNo)}`,
    },
    { text: line.partCode ?? DASH, color: MUTED },
    { text: line.description },
    { text: line.remarks ?? DASH, color: MUTED, fontSize: 8 },
    { text: line.quantity, alignment: 'right' },
    { text: line.unit },
    { text: peso(line.unitPrice), alignment: 'right' },
    { text: peso(line.lineTotal), alignment: 'right' },
  ]);
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: [16, 52, '*', 90, 34, 40, 58, 62],
      body: [header, ...rows],
    },
    layout: materialsLayout,
  };
}

function costSummary(data: PrintData): Content {
  return {
    columns: [
      {
        width: '*',
        table: {
          widths: ['*'],
          body: [[field('Amount in words', amountInWords(data.costs.total))]],
        },
        layout: gridLayout,
      },
      {
        width: 230,
        table: {
          widths: ['*', 'auto'],
          body: [
            [
              'Materials',
              { text: peso(data.costs.materials), alignment: 'right' },
            ],
            [
              'Other cost',
              { text: peso(data.costs.other), alignment: 'right' },
            ],
            [
              { text: 'TOTAL · PHP', bold: true, color: ACCENT },
              {
                text: peso(data.costs.total),
                bold: true,
                fontSize: 12,
                alignment: 'right',
              },
            ],
          ],
        },
        layout: gridLayout,
      },
    ],
    columnGap: 12,
  };
}

function receiptHeadingName(receipt: PrintReceipt): string {
  return shorten(receipt.fileName, MAX_HEADING_FILE_NAME);
}

function receiptList(receipts: PrintReceipt[]): Content[] {
  if (receipts.length === 0) return [];
  return [
    section(
      `Receipts · ${String(receipts.length)} attached, printed on the following pages`,
    ),
    {
      table: {
        widths: ['*', 'auto'],
        body: receipts.map((receipt, index) => [
          `${String(index + 1)} · ${receiptHeadingName(receipt)}`,
          {
            text: ['Page ', { pageReference: `receipt-${String(index + 1)}` }],
            color: MUTED,
          },
        ]),
      },
      layout: gridLayout,
    },
  ];
}

function notes(data: PrintData): Content[] {
  const rows: [string, string | null][] = [
    ['Returned', data.notes.returned],
    ['On hold', data.notes.onHold],
    ['Cancelled', data.notes.cancelled],
  ];
  const present = rows.filter(([, value]) => value);
  return present.length ? [section('Notes'), textRows(present)] : [];
}

function signatureLine(label: string, person: PrintSignatory | null): Content {
  return {
    stack: [
      { text: label, style: 'label', color: ACCENT, bold: true },
      { text: ' ', margin: [0, 18, 0, 0] },
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: 94,
            y2: 0,
            lineWidth: 0.75,
            lineColor: INK,
          },
        ],
      },
      { text: person?.name ?? ' ', bold: true, alignment: 'center' },
      {
        text: person?.designation ?? ' ',
        color: MUTED,
        fontSize: 8,
        alignment: 'center',
      },
      { text: 'Date: ____________', fontSize: 8, margin: [0, 6, 0, 0] },
    ],
  };
}

function signatures(data: PrintData): Content {
  const { signatories } = data;
  return {
    unbreakable: true,
    stack: [
      section('Signatures'),
      {
        columns: [
          signatureLine('Requested by', signatories.requestedBy),
          signatureLine('Approved by', signatories.approvedBy),
          signatureLine('Completed by', signatories.completedBy),
          signatureLine('Noted by', null),
          signatureLine('Received by', signatories.receivedBy),
        ],
        columnGap: 10,
      },
    ],
  };
}

function receiptPages(receipts: PrintReceipt[]): Content[] {
  return receipts.flatMap((receipt, index) => {
    const pages = Math.max(receipt.pageCount, 1);
    return Array.from({ length: pages }, (_, page): Content => {
      const heading: Content = {
        pageBreak: 'before',
        stack: [
          {
            text: `Receipt ${String(index + 1)} of ${String(receipts.length)}${pages > 1 ? ` · page ${String(page + 1)} of ${String(pages)}` : ''}`,
            style: 'section',
            ...(page === 0 ? { id: `receipt-${String(index + 1)}` } : {}),
          },
          { text: receiptHeadingName(receipt), bold: true, noWrap: true },
          {
            text: shorten(
              `Uploaded ${receipt.uploadedOn} by ${receipt.uploadedBy}`,
              MAX_HEADING_FILE_NAME,
            ),
            color: MUTED,
            noWrap: true,
            ...(page === 0 ? { id: `receipt-meta-${String(index + 1)}` } : {}),
          },
        ],
      };
      return { stack: [heading, receiptBody(receipt)] };
    });
  });
}

function receiptBody(receipt: PrintReceipt): Content {
  if (receipt.kind === 'image' && receipt.image)
    return {
      image: receipt.image,
      fit: [RECEIPT_FRAME.width, RECEIPT_FRAME.height],
      absolutePosition: { x: RECEIPT_FRAME.x, y: RECEIPT_FRAME.y },
    };
  if (receipt.kind === 'pdf')
    return {
      canvas: [
        {
          type: 'rect',
          x: 0,
          y: 0,
          w: RECEIPT_FRAME.width,
          h: RECEIPT_FRAME.height,
          lineColor: HAIR,
          lineWidth: 0.5,
        },
      ],
      absolutePosition: { x: RECEIPT_FRAME.x, y: RECEIPT_FRAME.y },
    };
  return {
    text: "This receipt couldn't be printed. Open it in Ignition to view it.",
    margin: [0, 24, 0, 0],
    color: MUTED,
  };
}

function slimHeader(data: PrintData): Content {
  return {
    margin: [PAGE_MARGINS[0], 24, PAGE_MARGINS[2], 0],
    columns: [
      { text: COMPANY_NAME, bold: true },
      {
        text: [{ text: 'JOB ORDER  ', color: ACCENT, bold: true }, data.number],
        alignment: 'right',
      },
    ],
  };
}

/** Page → materials subtotal for each page the materials table continues from. */
export function pageSubtotals(
  rowPages: ReadonlyMap<number, number>,
  materials: PrintData['materials'],
): Map<number, string> {
  const lastPage = Math.max(0, ...rowPages.values());
  const totals = new Map<number, Prisma.Decimal>();
  for (const line of materials) {
    const page = rowPages.get(line.lineNo);
    if (page === undefined || page === lastPage) continue;
    totals.set(
      page,
      (totals.get(page) ?? new Prisma.Decimal(0)).plus(line.lineTotal),
    );
  }
  return new Map([...totals].map(([page, total]) => [page, total.toFixed(2)]));
}

function footer(data: PrintData, rowPages: ReadonlyMap<number, number>) {
  return (currentPage: number, pageCount: number): Content => {
    const subtotal = pageSubtotals(rowPages, data.materials).get(currentPage);
    return {
      margin: [PAGE_MARGINS[0], subtotal ? 6 : 20, PAGE_MARGINS[2], 0],
      stack: [
        ...(subtotal
          ? [
              {
                text: `Subtotal this page PHP ${peso(subtotal)} · continued on page ${String(currentPage + 1)}`,
                alignment: 'right' as const,
                fontSize: 8,
                margin: [0, 0, 0, 6] as [number, number, number, number],
              },
            ]
          : []),
        {
          columns: [
            {
              text: `${data.number} · Printed ${data.printedAt} (Asia/Manila) by ${data.printedBy}`,
              color: MUTED,
              fontSize: 7.5,
            },
            {
              text: `Page ${String(currentPage)} of ${String(pageCount)}`,
              alignment: 'right',
              bold: true,
              fontSize: 7.5,
              width: 'auto',
            },
          ],
        },
      ],
    };
  };
}

/** The job order printout as a pdfmake document: form pages, then one page per receipt page. */
export function buildJobOrderDocument(
  data: PrintData,
  rowPages: ReadonlyMap<number, number> = new Map(),
): DocumentDefinition {
  return {
    pageSize: 'A4',
    pageMargins: PAGE_MARGINS,
    info: { title: data.number },
    defaultStyle: { font: 'Roboto', fontSize: 9, lineHeight: 1.15, color: INK },
    styles: {
      label: { fontSize: 7, color: MUTED, characterSpacing: 0.4 },
      section: {
        fontSize: 8,
        bold: true,
        color: ACCENT,
        characterSpacing: 1,
        margin: [0, 10, 0, 4],
      },
    },
    header: (currentPage: number) =>
      currentPage === 1 ? null : slimHeader(data),
    footer: footer(data, rowPages),
    content: [
      firstPageHeader(data),
      section('Job order and vehicle'),
      detailsGrid(data),
      section('Work'),
      textRows([
        ['Complaint', data.complaint],
        ['Diagnosis', data.diagnosis],
        ['Work done', data.workDescription],
        ['Remarks', data.remarks],
      ]),
      section('Materials'),
      materialsTable(data),
      section('Cost summary'),
      costSummary(data),
      ...receiptList(data.receipts),
      ...notes(data),
      signatures(data),
      ...receiptPages(data.receipts),
    ],
  };
}

/** Lays the document out once and records the page each material row lands on. */
export async function collectRowPages(
  data: PrintData,
): Promise<Map<number, number>> {
  const rowPages = new Map<number, number>();
  if (data.materials.length === 0) return rowPages;
  // Receipts come after the materials table, so leaving them out can't move its rows.
  await pdfMake
    .createPdf({
      ...buildJobOrderDocument({ ...data, receipts: [] }),
      pageBreakBefore: (node) => {
        const lineNo = /^mat-(\d+)$/.exec(node.id ?? '')?.[1];
        if (lineNo) rowPages.set(Number(lineNo), node.startPosition.pageNumber);
        return false;
      },
    })
    .getBuffer();
  return rowPages;
}

export async function renderJobOrderPdf(data: PrintData): Promise<Buffer> {
  // pdfmake draws footers before page-break hooks run, so the subtotals need a first layout pass.
  // Footers sit outside the content area, so both passes lay out the same pages.
  const rowPages = await collectRowPages(data);
  const form = await pdfMake
    .createPdf(buildJobOrderDocument(data, rowPages))
    .getBuffer();
  return embedPdfReceipts(form, data.receipts);
}

/** Draws each PDF receipt page into the empty frame pdfmake left for it (ADR-0015). */
async function embedPdfReceipts(
  printout: Buffer,
  receipts: PrintReceipt[],
): Promise<Buffer> {
  if (!receipts.some((receipt) => receipt.kind === 'pdf')) return printout;
  const doc = await PDFDocument.load(printout);
  const pages = doc.getPages();
  // Receipt pages are always the last ones, one page per receipt page, in order.
  let index =
    pages.length -
    receipts.reduce((sum, receipt) => sum + receipt.pageCount, 0);
  for (const receipt of receipts) {
    if (receipt.kind === 'pdf' && receipt.pdf) {
      const source = await PDFDocument.load(receipt.pdf);
      const embedded = await doc.embedPdf(source, source.getPageIndices());
      embedded.forEach((page, offset) => {
        const scale = Math.min(
          RECEIPT_FRAME.width / page.width,
          RECEIPT_FRAME.height / page.height,
          1,
        );
        const width = page.width * scale;
        const height = page.height * scale;
        const target = pages[index + offset];
        target.drawPage(page, {
          x: RECEIPT_FRAME.x + (RECEIPT_FRAME.width - width) / 2,
          // pdf-lib measures y from the bottom of the page.
          y: target.getHeight() - RECEIPT_FRAME.y - height,
          width,
          height,
        });
      });
    }
    index += receipt.pageCount;
  }
  return Buffer.from(await doc.save());
}
