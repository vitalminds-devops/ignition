import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { ApiException } from '#src/common/api-error.js';
import { checkedKey, VENDOR_KEY_LIMIT } from '#src/common/normalized-key.js';
import { PrismaClient, Prisma } from '#src/generated/prisma/client.js';
import type { Vendor } from '#src/generated/prisma/client.js';
import type { CreateInput, ListQuery, UpdateInput } from './vendors.schemas.js';

const omit = { nameKey: true } as const;
type VendorView = Omit<Vendor, 'nameKey'>;

@Injectable()
export class VendorsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly cls: ClsService,
  ) {}

  async list({ q, isActive, page, pageSize, sort }: ListQuery) {
    const search = q
      ? { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const }
      : undefined;
    const where: Prisma.VendorWhereInput = {
      isActive,
      OR: search ? [{ name: search }, { code: search }] : undefined,
    };
    const [field, direction] = sort.split(':') as [
      'name' | 'code',
      'asc' | 'desc',
    ];
    const [items, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.vendor.findMany({
          where,
          omit,
          orderBy: [{ [field]: direction }, { id: 'asc' }],
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.vendor.count({ where }),
    ]);
    return {
      items,
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async get(id: string, db: Prisma.TransactionClient = this.prisma) {
    const record = await db.vendor.findUnique({ where: { id }, omit });
    if (!record) throw new NotFoundException();
    return record;
  }

  async create(input: CreateInput) {
    const tx = this.audit.getTransaction();
    const after = await saveName(() =>
      tx.vendor.create({
        data: {
          ...input,
          nameKey: checkedKey(
            input.name.toLowerCase(),
            'name',
            VENDOR_KEY_LIMIT,
          ),
        },
        omit,
      }),
    );
    return this.audited(after);
  }

  async update(id: string, input: UpdateInput) {
    const tx = this.audit.getTransaction();
    await tx.$queryRaw`SELECT id FROM vendors WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await this.get(id, tx);
    const nameKey =
      input.name === undefined || input.name === before.name
        ? undefined
        : checkedKey(input.name.toLowerCase(), 'name', VENDOR_KEY_LIMIT);
    const after = await saveName(() =>
      tx.vendor.update({
        where: { id },
        data: { ...input, nameKey },
        omit,
      }),
    );
    return this.audited(after, before);
  }

  private audited(
    after: VendorView,
    before?: VendorView,
  ): AuditedResult<VendorView> {
    return {
      value: after,
      audit: {
        entityType: 'Vendor',
        entityId: after.id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before,
        after,
      },
    };
  }
}

async function saveName(write: () => Promise<VendorView>): Promise<VendorView> {
  try {
    return await write();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const message = 'A vendor with this name already exists.';
      throw new ApiException(409, 'CONFLICT', {
        message,
        details: [{ field: 'name', message }],
      });
    }
    throw error;
  }
}
