import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { buildAuditDiff, sanitizeAuditRecord } from './audit-diff.js';
import type { AuditSnapshot } from './audit-diff.js';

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
      data: {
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
      },
      select: { id: true },
    });
  }

  // Decorated handlers use this client for every write in the audited operation.
  getTransaction(): Prisma.TransactionClient {
    const tx = this.cls.get<Prisma.TransactionClient | undefined>(
      AUDIT_TRANSACTION,
    );
    if (!tx) throw new Error('An audited transaction is required.');
    return tx;
  }
}
