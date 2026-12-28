import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { Readable } from 'node:stream';
import { ClsService } from 'nestjs-cls';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { formatPersonName } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { toDay } from '#src/compliance/compliance-view.js';
import { appConfig } from '#src/config/app-config.js';
import { FILE_STORAGE } from '#src/files/file-storage.js';
import type { FileStorage } from '#src/files/file-storage.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type {
  JobOrderStatus,
  Prisma,
  ServiceType,
  UserRole,
} from '#src/generated/prisma/client.js';

export interface PrintSignatory {
  name: string;
  designation: string;
}

export interface PrintReceipt {
  fileName: string;
  uploadedBy: string;
  uploadedOn: string;
  kind: 'image' | 'pdf' | 'unreadable';
  /** JPEG data URL for image receipts. */
  image?: string;
  /** Pixel size of `image`, so the layout can center it. */
  imageSize?: { width: number; height: number };
  /** Source bytes for PDF receipts; the renderer embeds them, the layout ignores them. */
  pdf?: Uint8Array;
  pageCount: number;
}

export interface PrintMaterial {
  lineNo: number;
  partCode: string | null;
  description: string;
  remarks: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  lineTotal: string;
}

export interface PrintData {
  id: string;
  number: string;
  status: JobOrderStatus;
  serviceType: ServiceType;
  dateRequested: string;
  dateStarted: string | null;
  dateCompleted: string | null;
  odometer: string | null;
  complaint: string;
  diagnosis: string | null;
  workDescription: string | null;
  remarks: string | null;
  approval: string;
  driverName: string | null;
  mechanicName: string | null;
  vehicle: {
    plateNumber: string;
    brand: string;
    model: string;
    ownership: string;
    category: string | null;
    company: string | null;
  };
  materials: PrintMaterial[];
  costs: { materials: string; other: string; total: string };
  notes: {
    returned: string | null;
    onHold: string | null;
    cancelled: string | null;
  };
  signatories: {
    requestedBy: PrintSignatory | null;
    approvedBy: PrintSignatory | null;
    completedBy: PrintSignatory | null;
    receivedBy: PrintSignatory | null;
  };
  stamp: { label: string; date: string };
  qrUrl: string;
  printedBy: string;
  printedAt: string;
  receipts: PrintReceipt[];
}

export const STATUS_LABELS: Record<JobOrderStatus, string> = {
  DRAFT: 'Draft',
  FOR_APPROVAL: 'For approval',
  APPROVED: 'Approved',
  IN_PROGRESS: 'In progress',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};
const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  FLEET_OFFICER: 'Fleet Officer',
  MAINTENANCE_OFFICER: 'Maintenance Officer',
  VIEWER: 'Viewer',
  DRIVER: 'Driver',
};
const manilaTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `YYYY-MM-DD HH:mm` in Asia/Manila. */
export function formatManilaTime(date: Date): string {
  const part = Object.fromEntries(
    manilaTime.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}`;
}

// Big enough for a sharp print in the A4 frame, small enough to keep the PDF light.
const RECEIPT_IMAGE_BOX = { width: 1600, height: 2000 };
const RECEIPT_IMAGE_QUALITY = 80;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png']);

type ReceiptMeta = Pick<PrintReceipt, 'fileName' | 'uploadedBy' | 'uploadedOn'>;

async function imageReceipt(
  meta: ReceiptMeta,
  bytes: Buffer,
): Promise<PrintReceipt> {
  const { data, info } = await sharp(bytes)
    .rotate()
    .resize({ ...RECEIPT_IMAGE_BOX, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: RECEIPT_IMAGE_QUALITY })
    .toBuffer({ resolveWithObject: true });
  return {
    ...meta,
    kind: 'image',
    image: 'data:image/jpeg;base64,' + data.toString('base64'),
    imageSize: { width: info.width, height: info.height },
    pageCount: 1,
  };
}

async function pdfReceipt(
  meta: ReceiptMeta,
  bytes: Buffer,
): Promise<PrintReceipt> {
  const source = await PDFDocument.load(bytes);
  const pageCount = source.getPageCount();
  if (pageCount === 0) return unreadable(meta);
  // Embedding later must not fail the whole printout, so try it now (e.g. pages without content).
  const trial = await PDFDocument.create();
  await trial.embedPdf(source, source.getPageIndices());
  await trial.flush();
  return { ...meta, kind: 'pdf', pdf: new Uint8Array(bytes), pageCount };
}

function unreadable(meta: ReceiptMeta): PrintReceipt {
  return { ...meta, kind: 'unreadable', pageCount: 1 };
}

/** Readies one receipt for the printout; a file that can't be read becomes a placeholder page. */
export async function prepareReceipt(
  meta: ReceiptMeta,
  mimeType: string,
  bytes: Buffer,
): Promise<PrintReceipt> {
  try {
    if (IMAGE_TYPES.has(mimeType)) return await imageReceipt(meta, bytes);
    if (mimeType === 'application/pdf') return await pdfReceipt(meta, bytes);
  } catch {
    // Encrypted, damaged, or mislabeled files print as a placeholder (AC-23.6).
  }
  return unreadable(meta);
}

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream)
    chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

/** Reads one stored receipt; a storage failure prints a placeholder like any unreadable file (AC-23.6). */
export async function readReceipt(
  storage: FileStorage,
  row: Pick<
    PrintOrder['receipts'][number],
    'createdAt' | 'file' | 'uploadedBy'
  >,
): Promise<PrintReceipt> {
  const meta = {
    fileName: row.file.originalName,
    uploadedBy: formatPersonName(row.uploadedBy),
    uploadedOn: formatManilaTime(row.createdAt).slice(0, 10),
  };
  try {
    const stream = await storage.open(row.file.storageKey);
    if (!stream) return unreadable(meta);
    return await prepareReceipt(meta, row.file.mimeType, await readAll(stream));
  } catch {
    return unreadable(meta);
  }
}

const nameSelect = { firstName: true, middleName: true, lastName: true };
const signatorySelect = { ...nameSelect, jobTitle: true, role: true };
const printInclude = {
  vehicle: {
    select: {
      plateNumber: true,
      brand: true,
      model: true,
      ownership: true,
      category: { select: { name: true } },
      company: { select: { name: true } },
    },
  },
  driver: { select: nameSelect },
  mechanic: { select: nameSelect },
  createdBy: { select: signatorySelect },
  submittedBy: { select: signatorySelect },
  approvedBy: { select: signatorySelect },
  completedBy: { select: signatorySelect },
  materials: {
    include: { sparePart: { select: { code: true } } },
    orderBy: { lineNo: 'asc' },
  },
  events: {
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
  receipts: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      createdAt: true,
      file: {
        select: { originalName: true, mimeType: true, storageKey: true },
      },
      uploadedBy: { select: nameSelect },
    },
  },
} as const satisfies Prisma.JobOrderInclude;

export type PrintOrder = Prisma.JobOrderGetPayload<{
  include: typeof printInclude;
}>;
type SignatoryRecord = PrintOrder['createdBy'];

function signatory(user: SignatoryRecord | null): PrintSignatory | null {
  if (!user) return null;
  const jobTitle = user.jobTitle?.trim();
  return {
    name: formatPersonName(user),
    designation: jobTitle ? jobTitle : ROLE_LABELS[user.role],
  };
}

function approvalLabel(order: PrintOrder): string {
  if (order.approvedBy)
    return 'Approved · ' + formatPersonName(order.approvedBy);
  return order.status === 'FOR_APPROVAL' ? 'For approval' : 'Not approved';
}

function personName(person: PrintOrder['driver']): string | null {
  return person ? formatPersonName(person) : null;
}

export function toPrintData(
  order: PrintOrder,
  context: { appOrigin: string; printedBy: string; now: Date },
): Omit<PrintData, 'receipts'> {
  const lastEvent = order.events.at(0)?.createdAt;
  const driverName = personName(order.driver);
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    serviceType: order.serviceType,
    dateRequested: toDay(order.dateRequested),
    dateStarted: order.dateStarted ? toDay(order.dateStarted) : null,
    dateCompleted: order.dateCompleted ? toDay(order.dateCompleted) : null,
    odometer: order.odometer?.toFixed(1) ?? null,
    complaint: order.complaint,
    diagnosis: order.diagnosis,
    workDescription: order.workDescription,
    remarks: order.remarks,
    approval: approvalLabel(order),
    driverName,
    mechanicName: personName(order.mechanic),
    vehicle: {
      plateNumber: order.vehicle.plateNumber,
      brand: order.vehicle.brand,
      model: order.vehicle.model,
      ownership: order.vehicle.ownership === 'COMPANY' ? 'Company' : 'Personal',
      category: order.vehicle.category?.name ?? null,
      company: order.vehicle.company?.name ?? null,
    },
    materials: order.materials.map((line) => ({
      lineNo: line.lineNo,
      partCode: line.sparePart?.code ?? null,
      description: line.description,
      remarks: line.remarks,
      quantity: line.quantity.toFixed(2),
      unit: line.unit,
      unitPrice: line.unitPrice.toFixed(2),
      lineTotal: line.lineTotal.toFixed(2),
    })),
    costs: {
      materials: order.materialsCost.toFixed(2),
      other: order.otherCost.toFixed(2),
      total: order.totalCost.toFixed(2),
    },
    notes: {
      returned: order.returnNote,
      onHold: order.holdReason,
      cancelled: order.cancelReason,
    },
    signatories: {
      requestedBy: signatory(order.submittedBy ?? order.createdBy),
      approvedBy: signatory(order.approvedBy),
      completedBy: signatory(order.completedBy),
      receivedBy: driverName
        ? { name: driverName, designation: 'Driver' }
        : null,
    },
    stamp: {
      label: STATUS_LABELS[order.status],
      date: lastEvent
        ? formatManilaTime(lastEvent).slice(0, 10)
        : toDay(order.dateRequested),
    },
    qrUrl: `${context.appOrigin}/job-orders/${order.id}`,
    printedBy: context.printedBy,
    printedAt: formatManilaTime(context.now),
  };
}

@Injectable()
export class JobOrderPrintService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async load(orderId: string): Promise<PrintData> {
    const order = await this.prisma.jobOrder.findUnique({
      where: { id: orderId },
      include: printInclude,
    });
    if (!order) throw new NotFoundException();
    const user = this.cls.get<AuthSession>(REQUEST_SESSION).user;
    return {
      ...toPrintData(order, {
        appOrigin: this.config.origin,
        printedBy: formatPersonName(user),
        now: this.clock(),
      }),
      receipts: await this.receipts(order.receipts),
    };
  }

  private async receipts(
    rows: PrintOrder['receipts'],
  ): Promise<PrintReceipt[]> {
    const receipts: PrintReceipt[] = [];
    // Sequential reads keep one file in flight; prepared receipts stay in memory until the render.
    for (const row of rows) receipts.push(await readReceipt(this.storage, row));
    return receipts;
  }
}
