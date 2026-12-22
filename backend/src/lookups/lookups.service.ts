import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { ApiException } from '#src/common/api-error.js';
import { checkedKey, LOOKUP_KEY_LIMIT } from '#src/common/normalized-key.js';
import type { Paginated } from '#src/common/schemas.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import type {
  CreateLookupInput,
  ListLookupsQuery,
  ReorderLookupsInput,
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
const MAX_SORT_ORDER = 2_147_483_647;
type LookupType = LookupView['type'];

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
      findPage(page, pageSize, (offset) =>
        this.prisma.lookupValue.findMany({
          where,
          orderBy,
          select: lookupSelect,
          skip: offset,
          take: pageSize,
        }),
      ),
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
    const nameKey = toNameKey(input.name);
    await lockOrder(tx, input.type);
    const { sortOrder, updatedRows } =
      input.sortOrder === undefined
        ? await nextSortOrder(tx, input.type)
        : { sortOrder: input.sortOrder };
    const record = await saveName(() =>
      tx.lookupValue.create({
        data: { ...input, nameKey, sortOrder },
        select: lookupSelect,
      }),
    );
    const result = this.audited(record);
    if (updatedRows !== undefined) {
      result.audit.metadata = { compaction: { type: input.type, updatedRows } };
    }
    return result;
  }

  async update(
    lookupId: string,
    input: UpdateLookupInput,
  ): Promise<AuditedResult<LookupView>> {
    const tx = this.audit.getTransaction();
    const lookup = await tx.lookupValue.findUnique({
      where: { id: lookupId },
      select: { type: true },
    });
    if (!lookup) throw new NotFoundException();
    await lockOrder(tx, lookup.type);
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
          nameKey:
            input.name === undefined || input.name === before.name
              ? undefined
              : toNameKey(input.name),
        },
        select: lookupSelect,
      }),
    );
    return this.audited(after, before);
  }

  reorder({
    type,
    order,
  }: ReorderLookupsInput): Promise<{ updatedRows: number }> {
    return this.audit.runInTransaction(async (tx) => {
      await lockOrder(tx, type);
      const current = await tx.lookupValue.findMany({
        where: { type },
        select: lookupSelect,
      });
      const byId = new Map(current.map((row) => [row.id, row]));
      if (
        current.length !== order.length ||
        order.some(([id, rank, name]) => {
          const row = byId.get(id);
          return (
            !row ||
            row.sortOrder !== rank ||
            (name !== undefined && row.name !== name)
          );
        })
      ) {
        throw new ApiException(409, 'LOOKUP_ORDER_CHANGED', {
          message:
            'The list changed. Review the refreshed order and try again.',
        });
      }
      const changes = order.flatMap(([id, rank], sortOrder) =>
        rank === sortOrder ? [] : [{ id, sortOrder, previous: rank }],
      );
      if (changes.length) {
        await tx.$executeRaw`
          UPDATE lookup_values AS lookup
          SET sort_order = ranks.rank, updated_at = statement_timestamp()
          FROM jsonb_array_elements_text(${JSON.stringify(order.map(([id]) => id))}::jsonb)
            WITH ORDINALITY AS rows(id, position)
          CROSS JOIN LATERAL (SELECT (rows.position - 1)::int AS rank) AS ranks
          WHERE lookup.type = ${type}::lookup_type
            AND lookup.id = rows.id::uuid AND lookup.sort_order <> ranks.rank
        `;
        const actorId = this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
        await this.audit.recordMany(
          tx,
          changes.map(({ id, previous, sortOrder }) => ({
            action: 'lookup.updated',
            entityType: 'LookupValue',
            entityId: id,
            actorId,
            before: { sortOrder: previous },
            after: { sortOrder },
          })),
        );
      }
      return { updatedRows: changes.length };
    });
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
  return checkedKey(name.toLowerCase(), 'name', LOOKUP_KEY_LIMIT);
}

async function nextSortOrder(
  tx: Prisma.TransactionClient,
  type: LookupType,
): Promise<{ sortOrder: number; updatedRows?: number }> {
  const { _max } = await tx.lookupValue.aggregate({
    where: { type },
    _max: { sortOrder: true },
  });
  if (_max.sortOrder !== MAX_SORT_ORDER) {
    return { sortOrder: (_max.sortOrder ?? -1) + 1 };
  }
  const updatedRows = await tx.$executeRaw`
    WITH ranks AS (
      SELECT id, (row_number() OVER (ORDER BY sort_order, name, id) - 1)::int AS rank
      FROM lookup_values WHERE type = ${type}::lookup_type
    )
    UPDATE lookup_values AS lookup
    SET sort_order = ranks.rank, updated_at = statement_timestamp()
    FROM ranks
    WHERE lookup.id = ranks.id AND lookup.sort_order <> ranks.rank
  `;
  return {
    sortOrder: await tx.lookupValue.count({ where: { type } }),
    updatedRows,
  };
}

async function lockOrder(
  tx: Prisma.TransactionClient,
  type: LookupType,
): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('ignition.lookup.order'), hashtext(${type}))`;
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
