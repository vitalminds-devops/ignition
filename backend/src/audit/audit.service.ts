import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import type { Paginated } from '#src/common/schemas.js';
import { manilaTimestampRange } from '#src/common/date-range.js';
import type { AuditQuery } from './audit.controller.js';
import { buildAuditDiff, sanitizeAuditRecord } from './audit-diff.js';
import type { AuditSnapshot } from './audit-diff.js';
import { formatHistoryEntry } from './history.js';
import type { HistoryEntry } from './history.js';

export interface AuditEvent {
  action: string;
  entityType: string;
  entityId?: string | null;
  actorId?: string | null;
  before?: AuditSnapshot;
  after?: AuditSnapshot;
  metadata?: AuditSnapshot;
}

const AUDIT_TRANSACTION = Symbol('audit transaction');
const BEFORE_COMMIT = Symbol('before commit');
type BeforeCommit = (
  tx: Prisma.TransactionClient,
  value: unknown,
) => Promise<void>;
const actorSelect = {
  id: true,
  firstName: true,
  middleName: true,
  lastName: true,
} as const;
const latestFirst = [
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.AuditLogOrderByWithRelationInput[];
const historySelect = {
  id: true,
  action: true,
  entityType: true,
  changes: true,
  createdAt: true,
  actor: { select: actorSelect },
} as const;

function actorRef(
  actor: Prisma.UserGetPayload<{ select: typeof actorSelect }> | null,
) {
  return actor && { id: actor.id, name: formatPersonName(actor) };
}

@Injectable()
export class AuditService {
  constructor(
    private readonly cls: ClsService,
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
  ) {}

  runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) =>
      this.cls.runWith({ ...this.cls.get(), [AUDIT_TRANSACTION]: tx }, () =>
        work(tx),
      ),
    );
  }

  async record(tx: Prisma.TransactionClient, event: AuditEvent): Promise<void> {
    await tx.auditLog.create({
      data: this.writeData(event),
      select: { id: true },
    });
  }

  async recordMany(
    tx: Prisma.TransactionClient,
    events: AuditEvent[],
  ): Promise<void> {
    if (events.length) {
      await tx.auditLog.createMany({
        data: events.map((event) => this.writeData(event)),
      });
    }
  }

  private writeData(event: AuditEvent): Prisma.AuditLogCreateManyInput {
    return {
      action: event.action,
      actorId: event.actorId,
      entityType: event.entityType,
      entityId: event.entityId,
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- nestjs-cls types getId() as string, but it is undefined outside a request
      requestId: this.cls.getId()?.slice(0, 64),
      changes: buildAuditDiff(event.before, event.after),
      metadata: event.metadata
        ? sanitizeAuditRecord(event.metadata)
        : undefined,
    };
  }

  /** Adds a write to this request's audited transaction, run with the route's result just before it commits. */
  setBeforeCommit(work: BeforeCommit): void {
    this.cls.set(BEFORE_COMMIT, work);
  }

  async runBeforeCommit(
    tx: Prisma.TransactionClient,
    value: unknown,
  ): Promise<void> {
    await this.cls.get<BeforeCommit | undefined>(BEFORE_COMMIT)?.(tx, value);
  }

  // Decorated handlers use this client for every write in the audited operation.
  getTransaction(): Prisma.TransactionClient {
    const tx = this.cls.get<Prisma.TransactionClient | undefined>(
      AUDIT_TRANSACTION,
    );
    if (!tx) throw new Error('An audited transaction is required.');
    return tx;
  }

  async recentActivity(entityTypes?: string[]): Promise<HistoryEntry[]> {
    const rows = await this.prisma.auditLog.findMany({
      where: entityTypes ? { entityType: { in: entityTypes } } : undefined,
      orderBy: latestFirst,
      take: 10,
      select: historySelect,
    });
    return rows.map(({ actor, ...row }) =>
      formatHistoryEntry(row, actorRef(actor)),
    );
  }

  async list(query: AuditQuery) {
    const { page, pageSize, actorId, entityType, entityId, action } = query;
    const where = {
      actorId,
      entityType,
      entityId,
      action,
      createdAt: manilaTimestampRange(query),
    };
    const [rows, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.auditLog.findMany({
          where,
          orderBy: latestFirst,
          skip: offset,
          take: pageSize,
          select: {
            ...historySelect,
            entityId: true,
            metadata: true,
            requestId: true,
          },
        }),
      ),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map(({ actor, ...row }) => ({
        ...row,
        actor: actorRef(actor),
      })),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  /** One record's change history, newest first, for the profile History tabs (AC-40.3). */
  async listHistory(
    entityType: string,
    entityId: string,
    { page, pageSize }: { page: number; pageSize: number },
  ): Promise<Paginated<HistoryEntry>> {
    const where = { entityType, entityId };
    const [rows, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.auditLog.findMany({
          where,
          orderBy: latestFirst,
          skip: offset,
          take: pageSize,
          select: historySelect,
        }),
      ),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map(({ actor, ...row }) =>
        formatHistoryEntry(row, actorRef(actor)),
      ),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }
}

/** "Juan D. Cruz": first name, middle initial, last name. */
export function formatPersonName({
  firstName,
  middleName,
  lastName,
}: {
  firstName: string;
  middleName: string | null;
  lastName: string;
}): string {
  const initial = middleName?.trim().charAt(0);
  return [firstName, initial && initial + '.', lastName]
    .filter(Boolean)
    .join(' ');
}
