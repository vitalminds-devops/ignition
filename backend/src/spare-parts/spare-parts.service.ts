import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { ApiException } from '#src/common/api-error.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { StockMovementsService } from '#src/stock-movements/stock-movements.service.js';
import type { JobOrderIssueLine } from '#src/stock-movements/stock-movements.service.js';
import type {
  PartCreate,
  PartList,
  PartUpdate,
} from './spare-parts.schemas.js';

const include = {
  defaultVendor: { select: { id: true, name: true } },
} as const;
type Part = Prisma.SparePartGetPayload<{ include: typeof include }>;

function view({
  minimumStock,
  currentStock,
  lastUnitPrice,
  defaultVendorId: _vendorId,
  ...part
}: Part) {
  return {
    ...part,
    minimumStock: minimumStock.toFixed(2),
    currentStock: currentStock.toFixed(2),
    isLowStock: currentStock.lte(minimumStock),
    lastUnitPrice: lastUnitPrice
      ? { amount: lastUnitPrice.toFixed(2), currency: 'PHP' }
      : null,
  };
}

@Injectable()
export class SparePartsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly cls: ClsService,
    private readonly movements: StockMovementsService,
  ) {}

  async list({
    q,
    isActive,
    lowStock,
    defaultVendorId,
    sort,
    page,
    pageSize,
  }: PartList) {
    const text = q
      ? { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const }
      : null;
    const minimum = this.prisma.sparePart.fields.minimumStock;
    const where: Prisma.SparePartWhereInput = {
      isActive,
      defaultVendorId,
      OR: text ? [{ name: text }, { code: text }] : undefined,
      currentStock:
        lowStock === undefined
          ? undefined
          : lowStock
            ? { lte: minimum }
            : { gt: minimum },
    };
    const [field, direction] = sort.split(':') as [
      'name' | 'code' | 'currentStock',
      'asc' | 'desc',
    ];
    const [rows, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.sparePart.findMany({
          where,
          include,
          orderBy: [{ [field]: direction }, { id: 'asc' }],
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.sparePart.count({ where }),
    ]);
    return {
      items: rows.map(view),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  private async find(
    id: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<Part> {
    const part = await tx.sparePart.findUnique({ where: { id }, include });
    if (!part) throw new NotFoundException();
    return part;
  }

  async get(id: string) {
    return view(await this.find(id));
  }

  async history(id: string, pagination: { page: number; pageSize: number }) {
    await this.find(id);
    return this.audit.listHistory('SparePart', id, pagination);
  }

  async create(input: PartCreate) {
    const tx = this.audit.getTransaction();
    await this.checkVendor(tx, input.defaultVendorId);
    return this.audited(await tx.sparePart.create({ data: input, include }));
  }

  async update(id: string, input: PartUpdate) {
    const tx = this.audit.getTransaction();
    // Stock movements lock the part too, so none can slip in before the unit check.
    await tx.$queryRaw`SELECT id FROM spare_parts WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await this.find(id, tx);
    if (input.unit && input.unit !== before.unit)
      await this.assertUnitUnlocked(tx, before);
    if (input.defaultVendorId !== before.defaultVendorId)
      await this.checkVendor(tx, input.defaultVendorId);
    const after = await tx.sparePart.update({
      where: { id },
      data: input,
      include,
    });
    return this.audited(after, before);
  }

  issueForJobOrder(lines: JobOrderIssueLine[], tx: Prisma.TransactionClient) {
    return this.movements.issueForJobOrder(lines, tx);
  }

  /** AC-33.3: recorded quantities would change meaning with the unit. */
  private async assertUnitUnlocked(
    tx: Prisma.TransactionClient,
    part: Part,
  ): Promise<void> {
    const movements = await tx.stockMovement.count({
      where: { sparePartId: part.id },
    });
    if (!movements && part.currentStock.isZero()) return;
    const message =
      "This part already has stock records, so its unit can't change. Add a new part for the other unit.";
    throw new ApiException(422, 'PART_UNIT_LOCKED', {
      message,
      details: [{ field: 'unit', message }],
    });
  }

  private async checkVendor(tx: Prisma.TransactionClient, id?: string | null) {
    if (!id) return;
    const vendor = await tx.vendor.findUnique({
      where: { id },
      select: { isActive: true },
    });
    if (!vendor?.isActive) {
      const message = 'Choose an active vendor.';
      throw new ApiException(422, 'INACTIVE_REFERENCE', {
        message,
        details: [{ field: 'defaultVendorId', message }],
      });
    }
  }

  private audited(
    after: Part,
    before?: Part,
  ): AuditedResult<ReturnType<typeof view>> {
    const value = view(after);
    return {
      value,
      audit: {
        entityType: 'SparePart',
        entityId: after.id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before: before && view(before),
        after: value,
      },
    };
  }
}
