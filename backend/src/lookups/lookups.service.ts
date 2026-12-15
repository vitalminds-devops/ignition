import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { ApiException } from '#src/common/api-error.js';
import type { Paginated } from '#src/common/schemas.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import type {
  CreateLookupInput,
  ListLookupsQuery,
  UpdateLookupInput,
} from './lookups.schemas.js';
import { assertLookupReferences } from './lookup-references.js';
import type { LookupReference } from './lookup-references.js';

const lookupSelect = {
  id: true,
  type: true,
  name: true,
  isActive: true,
  sortOrder: true,
} as const satisfies Prisma.LookupValueSelect;

export type LookupView = Prisma.LookupValueGetPayload<{
  select: typeof lookupSelect;
}>;

@Injectable()
export class LookupsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListLookupsQuery): Promise<Paginated<LookupView>> {
    const { page, pageSize, sort, type, isActive, q } = query;
    const where: Prisma.LookupValueWhereInput = {
      type,
      isActive,
      name: q
        ? { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' }
        : undefined,
    };
    const [field, direction] = sort.split(':') as [
      'sortOrder' | 'name',
      'asc' | 'desc',
    ];
    const orderBy: Prisma.LookupValueOrderByWithRelationInput[] = [
      { [field]: direction },
      ...(field === 'name' ? [] : [{ name: 'asc' as const }]),
      { id: 'asc' },
    ];
    const [items, totalItems] = await Promise.all([
      this.prisma.lookupValue.findMany({
        where,
        orderBy,
        select: lookupSelect,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.lookupValue.count({ where }),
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

  async create(input: CreateLookupInput): Promise<AuditedResult<LookupView>> {
    const tx = this.audit.getTransaction();
    const sortOrder = input.sortOrder ?? (await nextSortOrder(tx, input));
    const record = await saveName(() =>
      tx.lookupValue.create({
        data: { ...input, nameKey: toNameKey(input.name), sortOrder },
        select: lookupSelect,
      }),
    );
    return this.audited(record);
  }

  async update(
    lookupId: string,
    input: UpdateLookupInput,
  ): Promise<AuditedResult<LookupView>> {
    const tx = this.audit.getTransaction();
    const before = await tx.lookupValue.findUnique({
      where: { id: lookupId },
      select: lookupSelect,
    });
    if (!before) throw new NotFoundException();
    const after = await saveName(() =>
      tx.lookupValue.update({
        where: { id: lookupId },
        data: {
          ...input,
          nameKey: input.name === undefined ? undefined : toNameKey(input.name),
        },
        select: lookupSelect,
      }),
    );
    return this.audited(after, before);
  }

  /** Checks lookup ids sent by a client: they exist, have the field's type, and are active unless already on the record. */
  assertReferences(
    tx: Prisma.TransactionClient,
    references: LookupReference[],
  ): Promise<void> {
    return assertLookupReferences(tx, references);
  }

  private audited(
    after: LookupView,
    before?: LookupView,
  ): AuditedResult<LookupView> {
    return {
      value: after,
      audit: {
        entityType: 'LookupValue',
        entityId: after.id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before,
        after,
      },
    };
  }
}

function toNameKey(name: string): string {
  return name.toLowerCase();
}

async function nextSortOrder(
  tx: Prisma.TransactionClient,
  { type }: CreateLookupInput,
): Promise<number> {
  const { _max } = await tx.lookupValue.aggregate({
    where: { type },
    _max: { sortOrder: true },
  });
  return (_max.sortOrder ?? -1) + 1;
}

async function saveName(write: () => Promise<LookupView>): Promise<LookupView> {
  try {
    return await write();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ApiException(409, 'CONFLICT', {
        message: 'This name is already in the list.',
        details: [
          { field: 'name', message: 'This name is already in the list.' },
        ],
      });
    }
    throw error;
  }
}
