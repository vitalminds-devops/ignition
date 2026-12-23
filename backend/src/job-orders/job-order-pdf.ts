import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import pdfMake from 'pdfmake';
import type { Content, CustomTableLayout, TableCell } from 'pdfmake';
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
// Roboto Mono ships with this module (SIL OFL, fonts/OFL.txt); the build copies it next to the output.
const monoFonts = fileURLToPath(new URL('./fonts/', import.meta.url));
// The document only embeds the bundled fonts; never fetch URLs or read other files.
pdfMake.setUrlAccessPolicy(() => false);
pdfMake.setLocalAccessPolicy(
  (path) => path.startsWith(fonts) || path.startsWith(monoFonts),
);
pdfMake.addFonts({
  Roboto: {
    normal: join(fonts, 'Roboto-Regular.ttf'),
    bold: join(fonts, 'Roboto-Medium.ttf'),
  },
  RobotoMono: {
    normal: join(monoFonts, 'RobotoMono-Regular.ttf'),
    bold: join(monoFonts, 'RobotoMono-Medium.ttf'),
  },
});

type DocumentDefinition = Parameters<typeof pdfMake.createPdf>[0];

// Placeholders until the company supplies its details (PRD open question).
const COMPANY_NAME = 'MyFi Network Inc.';
const COMPANY_ADDRESS_LINES = [
  'VRA Bldg., Roxas Drive corner Gumamela Street,',
  'Brgy. Lumang Bayan, Calapan City, Oriental Mindoro',
];
const LOGO_SIZE = 46;
// The MyFi wifi mark, traced from the company's logo; drawn inline so no file access is needed.
const COMPANY_LOGO_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">',
  '<title>MyFi Network Inc.</title>',
  '<path d="M-0.22 58.32 A81.5 81.5 0 0 1 128.22 58.32 L118.37 66.02 A69 69 0 0 0 9.63 66.02 Z" fill="#5FB9E3"/>',
  '<path d="M9.63 66.02 A69 69 0 0 1 118.37 66.02 L108.92 73.41 A57 57 0 0 0 19.08 73.41 Z" fill="#3F9ED3"/>',
  '<path d="M28.15 80.49 A45.5 45.5 0 0 1 99.85 80.49 L90.00 88.18 A33 33 0 0 0 38.00 88.18 Z" fill="#3D98CE"/>',
  '<path d="M38.00 88.18 A33 33 0 0 1 90.00 88.18 L81.34 94.96 A22 22 0 0 0 46.66 94.96 Z" fill="#0F6FA6"/>',
  '<circle cx="63.5" cy="108.5" r="10.5" fill="#035689"/>',
  '<path d="M0 97 L31 128 L0 128 Z" fill="#055587"/>',
  '<path d="M128 97 L97 128 L128 128 Z" fill="#055587"/>',
  '</svg>',
].join('');

const PAGE_MARGINS: [number, number, number, number] = [40, 64, 40, 56];
const PAGE_WIDTH = 595.28;
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGINS[0] - PAGE_MARGINS[2];
const ACCENT_BAR_HEIGHT = 5;
const PAGE_BOTTOM = 841.89 - PAGE_MARGINS[3];
// Keeps the pinned signatures a hair above the bottom margin so rounding never pushes them to a new page.
const SLACK_BUFFER = 4;
const SIGNATURE_GAP = 18;
const SIGNATURE_COUNT = 5;
const SIGNATURE_WIDTH =
  (PAGE_WIDTH -
    PAGE_MARGINS[0] -
    PAGE_MARGINS[2] -
    (SIGNATURE_COUNT - 1) * SIGNATURE_GAP) /
  SIGNATURE_COUNT;
const SIGNING_SPACE = 28;
// In the empty middle of the page-1 header, so it never covers the approver or other details.
// Over the Noted by column, relative to the top of the signature columns, like a stamp beside the signatures.
const STAMP_SPOT = { x: 299, y: -24 };
// Small enough that the stamp stays clear of the signers' names and the Received by column.
const STAMP_JITTER = { x: 10, y: 4 };
const STAMP_TILT = { min: -12, max: -4 };
const STAMP_OPACITY = { min: 0.75, max: 0.9 };
const STAMP_SPECKLES = 14;
const STAMP_TEXT_WIDTH = 104;
const STAMP_LETTER_SPACING = 2;
const STAMP_MAX_FONT_SIZE = 14;
// Average width of an uppercase letter, as a share of the font size.
const CAPS_WIDTH_PER_EM = 0.68;
const MAX_HEADING_FILE_NAME = 80;
/** Where a PDF receipt page goes, in points from the page's top-left corner. */
export const RECEIPT_FRAME = { x: 40, y: 124, width: 515.28, height: 666 };
const RECEIPT_IMAGE_PADDING = 12;

const INK = '#14191B';
const MUTED = '#626B6F';
const HAIR = '#D3D8D9';
const FILL = '#F1F3F3';
const ZEBRA = '#F7F8F8';
const ACCENT = '#1F4F8F';
const ACCENT_TINT = '#EBF1F9';
const MONO = 'RobotoMono';
const PAPER = '#FFFFFF';
const DASH = '—';
const SECTION_RULE_Y = 4.5;
// Page 1 has no running header, so its header block starts higher than later pages' content.
const FIRST_PAGE_LIFT = 40;

const STAMP_COLORS: Partial<Record<PrintData['status'], string>> = {
  COMPLETED: '#0B6B35',
  CANCELLED: '#B42318',
};

const gridLayout: CustomTableLayout = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => HAIR,
  vLineColor: () => HAIR,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};
// #, part code, material, remarks, qty, unit, unit price, amount.
const MATERIAL_WIDTHS: (number | '*')[] = [14, 46, '*', 124, 24, 34, 50, 54];
// Row 0 is the section title, row 1 the column headings, then the lines.
const MATERIAL_HEADINGS_ROW = 1;
const materialsLayout: CustomTableLayout = {
  vLineWidth: () => 0,
  // No rule above the title, a dark rule under the headings and at the end, faint rules between lines.
  hLineWidth: (row, node) => {
    if (row === 0) return 0;
    if (row === MATERIAL_HEADINGS_ROW + 1) return 1;
    return row === node.table.body.length ? 1.5 : 0.5;
  },
  hLineColor: (row, node) =>
    row === MATERIAL_HEADINGS_ROW + 1 || row === node.table.body.length
      ? INK
      : FILL,
  fillColor: (row) => {
    if (row === MATERIAL_HEADINGS_ROW) return FILL;
    return row > MATERIAL_HEADINGS_ROW && row % 2 === 1 ? ZEBRA : null;
  },
  paddingLeft: (column) => (column === 0 ? 0 : 3),
  paddingRight: () => 3,
  paddingTop: (row) => (row === 0 ? 0 : 3),
  paddingBottom: (row) => (row === 0 ? 0 : 3),
};

function peso(amount: string): string {
  const [whole, cents = '00'] = amount.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents;
}

function withThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** `84215.0` → `84,215`; a reading with tenths keeps them. */
function odometerText(odometer: string): string {
  const [whole, tenths = '0'] = odometer.split('.');
  return withThousands(whole) + (tenths === '0' ? '' : '.' + tenths);
}

/** `5.00` → `5`; `2.50` stays `2.50`, as entered on the form. */
function quantityText(quantity: string): string {
  const [whole, fraction = '00'] = quantity.split('.');
  return fraction === '00' ? withThousands(whole) : quantity;
}

function shorten(value: string, limit: number): string {
  const chars = Array.from(value);
  return chars.length <= limit
    ? value
    : chars.slice(0, limit - 1).join('') + '…';
}

interface Section {
  margin: [number, number, number, number];
  stack: Content[];
}

function section(title: string, width = CONTENT_WIDTH): Section {
  return {
    margin: [0, 10, 0, 4],
    stack: [
      // The hairline runs behind the title at mid-height; the title's paper background hides it there.
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: SECTION_RULE_Y,
            x2: width,
            y2: SECTION_RULE_Y,
            lineWidth: 0.5,
            lineColor: HAIR,
          },
        ],
        margin: [0, 0, 0, -SECTION_RULE_Y - 0.5],
      },
      {
        text: title.toUpperCase() + '   ',
        style: 'section',
        background: PAPER,
      },
    ],
  };
}

/** A repeatable pseudo-random sequence in [0, 1) from a string (FNV-1a seed, mulberry32 steps). */
function seededRandom(seed: string): () => number {
  let hash = 2166136261;
  for (const char of seed)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export interface StampStyle {
  x: number;
  y: number;
  angle: number;
  opacity: number;
  /** Paper-coloured specks over the ink, like a worn rubber stamp. */
  speckles: { cx: number; cy: number; r: number }[];
}

/**
 * How the status stamp lands on one job order: a hand-stamped look that differs between job
 * orders but is the same on every reprint of one, so copies match.
 */
export function stampStyle(seed: string): StampStyle {
  const random = seededRandom(seed);
  const between = (min: number, max: number): number =>
    min + random() * (max - min);
  return {
    x: STAMP_SPOT.x + between(-STAMP_JITTER.x, STAMP_JITTER.x),
    y: STAMP_SPOT.y + between(-STAMP_JITTER.y, STAMP_JITTER.y),
    angle: between(STAMP_TILT.min, STAMP_TILT.max),
    opacity: between(STAMP_OPACITY.min, STAMP_OPACITY.max),
    speckles: Array.from({ length: STAMP_SPECKLES }, () => ({
      cx: between(6, 124),
      cy: between(10, 50),
      r: between(0.5, 1.6),
    })),
  };
}

/** The largest label size, up to 14 pt, that fits inside the stamp's border. */
export function stampFontSize(label: string): number {
  const perCharacter = STAMP_TEXT_WIDTH / label.length - STAMP_LETTER_SPACING;
  return Math.min(STAMP_MAX_FONT_SIZE, perCharacter / CAPS_WIDTH_PER_EM);
}

function stampSvg(data: PrintData, style: StampStyle): string {
  const color = STAMP_COLORS[data.status] ?? ACCENT;
  const label = data.stamp.label.toUpperCase();
  const specks = style.speckles.map(
    ({ cx, cy, r }) =>
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(2)}" fill="${PAPER}" fill-opacity="0.85"/>`,
  );
  return [
    '<svg width="130" height="60" viewBox="0 0 130 60">',
    `<g transform="rotate(${style.angle.toFixed(2)} 65 30)" opacity="${style.opacity.toFixed(2)}">`,
    `<rect x="6" y="10" width="118" height="40" fill="none" stroke="${color}" stroke-width="2.5"/>`,
    `<rect x="10" y="14" width="110" height="32" fill="none" stroke="${color}" stroke-width="0.8"/>`,
    `<text x="65" y="32" text-anchor="middle" font-size="${stampFontSize(label).toFixed(1)}" font-weight="bold" letter-spacing="${String(STAMP_LETTER_SPACING)}" fill="${color}">${label}</text>`,
    `<text x="65" y="43" text-anchor="middle" font-size="8" fill="${color}">${data.stamp.date}</text>`,
    ...specks,
    '</g></svg>',
  ].join('');
}

function stamp(data: PrintData): Content {
  const style = stampStyle(data.id);
  return {
    svg: stampSvg(data, style),
    // Detached: drawn over the signatures without taking space in the layout.
    relativePosition: { x: style.x, y: style.y },
  };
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
  return {
    margin: [0, -FIRST_PAGE_LIFT, 0, 0],
    stack: [
      {
        columns: [
          { svg: COMPANY_LOGO_SVG, width: LOGO_SIZE, height: LOGO_SIZE },
          {
            width: '*',
            stack: [
              { text: COMPANY_NAME, fontSize: 14, bold: true },
              ...COMPANY_ADDRESS_LINES.map((line) => ({
                text: line,
                color: MUTED,
                fontSize: 8,
              })),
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
              { text: data.number, fontSize: 16, bold: true, font: MONO },
              {
                text: `${data.serviceType === 'REPAIR' ? 'Repair' : 'Maintenance'} · requested ${data.dateRequested}`,
                color: MUTED,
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
            x2: CONTENT_WIDTH,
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
          field(
            'Odometer',
            data.odometer ? `${odometerText(data.odometer)} km` : null,
          ),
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
      widths: [64, '*'],
      body: rows.map(([label, value]) => [
        { text: label.toUpperCase(), style: 'label', margin: [0, 2, 0, 0] },
        { text: value ?? DASH },
      ]),
    },
    // Outer box and row rules only; no rule between the label and its text.
    layout: {
      ...gridLayout,
      vLineWidth: (column, node) =>
        column === 0 || column === node.table.body[0].length ? 0.5 : 0,
    },
  };
}

function materialsTable(data: PrintData): Content {
  if (data.materials.length === 0)
    return {
      stack: [section('Materials'), { text: 'No materials recorded.' }],
    };
  // The section title is a header row so it repeats with the column headings on every page.
  const title: TableCell[] = [
    {
      ...section('Materials'),
      colSpan: MATERIAL_WIDTHS.length,
    },
    ...MATERIAL_WIDTHS.slice(1).map(() => ({})),
  ];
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
    line.partCode
      ? { text: line.partCode, color: MUTED, font: MONO, fontSize: 8 }
      : { text: DASH, color: MUTED },
    { text: line.description },
    { text: line.remarks ?? DASH, color: MUTED, fontSize: 7.5 },
    { text: quantityText(line.quantity), alignment: 'right' },
    { text: line.unit },
    { text: peso(line.unitPrice), alignment: 'right' },
    { text: peso(line.lineTotal), alignment: 'right' },
  ]);
  return {
    table: {
      headerRows: 2,
      dontBreakRows: true,
      widths: MATERIAL_WIDTHS,
      body: [title, header, ...rows],
    },
    layout: materialsLayout,
  };
}

const totalsLayout: CustomTableLayout = {
  // A heavy outline and a heavy rule above the total, hairlines elsewhere.
  hLineWidth: (row, node) =>
    row === 0 || row >= node.table.body.length - 1 ? 1.2 : 0.5,
  vLineWidth: (column, node) =>
    column === 0 || column === node.table.body[0].length ? 1.2 : 0,
  hLineColor: (row, node) =>
    row === 0 || row >= node.table.body.length - 1 ? INK : HAIR,
  vLineColor: () => INK,
  fillColor: (row, node) =>
    row === node.table.body.length - 1 ? ACCENT_TINT : null,
  paddingTop: () => 5,
  paddingBottom: () => 5,
  paddingLeft: () => 8,
  paddingRight: () => 8,
};

function costSummary(data: PrintData): Content {
  const lines = data.materials.length;
  return {
    columns: [
      {
        width: '*',
        table: {
          widths: ['*'],
          body: [
            [
              {
                stack: [
                  { text: 'AMOUNT IN WORDS', style: 'label' },
                  {
                    text: amountInWords(data.costs.total),
                    bold: true,
                    fontSize: 9.5,
                    margin: [0, 3, 0, 0],
                  },
                ],
                margin: [2, 8, 2, 8],
              },
            ],
          ],
        },
        layout: gridLayout,
      },
      {
        width: 230,
        table: {
          widths: ['*', 'auto'],
          body: [
            [
              `Materials (${String(lines)} ${lines === 1 ? 'line' : 'lines'})`,
              { text: peso(data.costs.materials), alignment: 'right' },
            ],
            [
              'Other cost',
              { text: peso(data.costs.other), alignment: 'right' },
            ],
            [
              {
                text: 'TOTAL · PHP',
                bold: true,
                color: ACCENT,
                characterSpacing: 1,
                fontSize: 8,
                margin: [0, 3, 0, 0],
              },
              {
                text: peso(data.costs.total),
                bold: true,
                fontSize: 13,
                alignment: 'right',
              },
            ],
          ],
        },
        layout: totalsLayout,
      },
    ],
    columnGap: 12,
  };
}

function receiptHeadingName(receipt: PrintReceipt): string {
  return shorten(receipt.fileName, MAX_HEADING_FILE_NAME);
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
      {
        text: label.toUpperCase(),
        style: 'label',
        color: ACCENT,
        bold: true,
        alignment: 'center',
      },
      { text: ' ', margin: [0, SIGNING_SPACE, 0, 0] },
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: SIGNATURE_WIDTH,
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
      {
        text: 'Date: ____________',
        fontSize: 8,
        alignment: 'center',
        margin: [0, 6, 0, 0],
      },
    ],
  };
}

/** `slack` points of space above the block push it down to the bottom of its page. */
function signatures(data: PrintData, slack: number): Content[] {
  const { signatories } = data;
  return [
    {
      unbreakable: true,
      margin: [0, slack, 0, 0],
      stack: [
        section('Signatures'),
        // Before the columns, so its offset counts from the top of the signatures.
        stamp(data),
        {
          columns: [
            signatureLine('Requested by', signatories.requestedBy),
            signatureLine('Approved by', signatories.approvedBy),
            signatureLine('Completed by', signatories.completedBy),
            signatureLine('Noted by', null),
            signatureLine('Received by', signatories.receivedBy),
          ],
          columnGap: SIGNATURE_GAP,
        },
      ],
    },
    // A marker right after the block, so the first layout pass can see where it ends.
    { text: ' ', fontSize: 1, lineHeight: 1, id: 'signatures-end' },
  ];
}

function receiptPages(receipts: PrintReceipt[]): Content[] {
  return receipts.flatMap((receipt, index) => {
    const pages = Math.max(receipt.pageCount, 1);
    return Array.from({ length: pages }, (_, page): Content => {
      const pageLabel =
        receipt.kind === 'pdf'
          ? ` · page ${String(page + 1)} of ${String(pages)}`
          : '';
      const heading: Content = {
        pageBreak: 'before',
        stack: [
          {
            ...section(
              `Receipt ${String(index + 1)} of ${String(receipts.length)}`,
            ),
            margin: [0, 0, 0, 4],
          },
          { text: receiptHeadingName(receipt), bold: true, noWrap: true },
          {
            text: shorten(
              `Uploaded ${receipt.uploadedOn} by ${receipt.uploadedBy}${pageLabel}`,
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

function receiptFrame(fill?: string): Content {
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
        ...(fill ? { color: fill } : {}),
      },
    ],
    absolutePosition: { x: RECEIPT_FRAME.x, y: RECEIPT_FRAME.y },
  };
}

/** Fits an image inside the frame with padding, centered both ways. */
export function placeReceiptImage(size: { width: number; height: number }): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const room = {
    width: RECEIPT_FRAME.width - 2 * RECEIPT_IMAGE_PADDING,
    height: RECEIPT_FRAME.height - 2 * RECEIPT_IMAGE_PADDING,
  };
  const scale = Math.min(room.width / size.width, room.height / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  return {
    x: RECEIPT_FRAME.x + (RECEIPT_FRAME.width - width) / 2,
    y: RECEIPT_FRAME.y + (RECEIPT_FRAME.height - height) / 2,
    width,
    height,
  };
}

function receiptBody(receipt: PrintReceipt): Content {
  if (receipt.kind === 'image' && receipt.image && receipt.imageSize) {
    const { x, y, width, height } = placeReceiptImage(receipt.imageSize);
    return {
      stack: [
        receiptFrame(FILL),
        {
          image: receipt.image,
          width,
          height,
          absolutePosition: { x, y },
        },
      ],
    };
  }
  if (receipt.kind === 'pdf') return receiptFrame();
  return {
    stack: [
      receiptFrame(FILL),
      {
        text: "This receipt couldn't be printed. Open it in Ignition to view it.",
        color: MUTED,
        alignment: 'center',
        absolutePosition: {
          x: RECEIPT_FRAME.x,
          y: RECEIPT_FRAME.y + RECEIPT_FRAME.height / 2 - 6,
        },
      },
    ],
  };
}

function slimHeader(data: PrintData): Content {
  return {
    margin: [PAGE_MARGINS[0], 16, PAGE_MARGINS[2], 0],
    stack: [
      {
        columns: [
          {
            text: COMPANY_NAME,
            bold: true,
            fontSize: 10,
            margin: [0, 10, 0, 0],
          },
          {
            width: 'auto',
            alignment: 'right',
            stack: [
              {
                text: 'JOB ORDER',
                color: ACCENT,
                bold: true,
                fontSize: 8.5,
                characterSpacing: 2,
              },
              { text: data.number, font: MONO, bold: true, fontSize: 13 },
            ],
          },
        ],
      },
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 4,
            x2: CONTENT_WIDTH,
            y2: 4,
            lineWidth: 1,
            lineColor: INK,
          },
        ],
      },
    ],
  };
}

function accentBar(): Content {
  return {
    canvas: [
      {
        type: 'rect',
        x: 0,
        y: 0,
        w: PAGE_WIDTH,
        h: ACCENT_BAR_HEIGHT,
        color: ACCENT,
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
                text: [
                  { text: 'Subtotal this page ', color: MUTED },
                  { text: `PHP ${peso(subtotal)}`, bold: true },
                  {
                    text: ` · continued on page ${String(currentPage + 1)}`,
                    color: MUTED,
                  },
                ],
                alignment: 'right' as const,
                fontSize: 8,
                margin: [0, 0, 0, 6] as [number, number, number, number],
              },
            ]
          : []),
        {
          canvas: [
            {
              type: 'line',
              x1: 0,
              y1: 0,
              x2: CONTENT_WIDTH,
              y2: 0,
              lineWidth: 0.5,
              lineColor: HAIR,
            },
          ],
          margin: [0, 0, 0, 5] as [number, number, number, number],
        },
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

/** What the first layout pass learns for the final one. */
export interface FormLayout {
  /** Material line number → the page it lands on. */
  rowPages: ReadonlyMap<number, number>;
  /** Free space below the signatures on their page, in points. */
  signatureSlack: number;
}

const NO_LAYOUT: FormLayout = { rowPages: new Map(), signatureSlack: 0 };

/** The job order printout as a pdfmake document: form pages, then one page per receipt page. */
export function buildJobOrderDocument(
  data: PrintData,
  { rowPages, signatureSlack }: FormLayout = NO_LAYOUT,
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
      },
    },
    background: accentBar,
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
      materialsTable(data),
      section('Cost summary'),
      costSummary(data),
      ...notes(data),
      ...signatures(data, signatureSlack),
      ...receiptPages(data.receipts),
    ],
  };
}

/** Lays the form out once: where each material row lands and how much room is left under the signatures. */
export async function measureLayout(data: PrintData): Promise<FormLayout> {
  const rowPages = new Map<number, number>();
  let signaturesEnd = PAGE_BOTTOM;
  // Receipts come after the form, so leaving them out can't move anything measured here.
  await pdfMake
    .createPdf({
      ...buildJobOrderDocument({ ...data, receipts: [] }),
      pageBreakBefore: (node) => {
        const lineNo = /^mat-(\d+)$/.exec(node.id ?? '')?.[1];
        if (lineNo) rowPages.set(Number(lineNo), node.startPosition.pageNumber);
        if (node.id === 'signatures-end')
          signaturesEnd = node.startPosition.top;
        return false;
      },
    })
    .getBuffer();
  return {
    rowPages,
    signatureSlack: Math.max(0, PAGE_BOTTOM - SLACK_BUFFER - signaturesEnd),
  };
}

export async function renderJobOrderPdf(data: PrintData): Promise<Buffer> {
  // pdfmake draws footers before page-break hooks run, and only a finished layout shows the space
  // under the signatures, so both need a first pass. Footers sit outside the content area and the
  // signature margin only fills space already empty, so both passes break pages the same way.
  const layout = await measureLayout(data);
  const form = await pdfMake
    .createPdf(buildJobOrderDocument(data, layout))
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
