import { subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { AuditService, formatPersonName } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { ApiException } from '#src/common/api-error.js';
import { FileOwnerRegistry } from '#src/files/file-owner.registry.js';
import { FilesService } from '#src/files/files.service.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { isLocked } from './job-order-transitions.js';

const category = 'JOB_ORDER_RECEIPT';
const receiptInclude = {
  file: {
    select: {
      id: true,
      category: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      thumbnailKey: true,
    },
  },
  uploadedBy: {
    select: { id: true, firstName: true, middleName: true, lastName: true },
  },
} as const satisfies Prisma.JobOrderReceiptInclude;

function receiptView(
  row: Prisma.JobOrderReceiptGetPayload<{ include: typeof receiptInclude }>,
) {
  const { thumbnailKey, ...file } = row.file;
  return {
    id: row.id,
    file: { ...file, hasThumbnail: thumbnailKey !== null },
    uploadedBy: {
      id: row.uploadedBy.id,
      name: formatPersonName(row.uploadedBy),
    },
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class JobOrderReceiptsService implements OnModuleInit {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly cls: ClsService,
    private readonly files: FilesService,
    private readonly owners: FileOwnerRegistry,
  ) {}

  onModuleInit() {
    this.owners.register(category, this);
  }

  async isReferenced(fileId: string, tx: Prisma.TransactionClient) {
    return Boolean(
      await tx.jobOrderReceipt.findUnique({
        where: { fileId },
        select: { id: true },
      }),
    );
  }

  async canRead(
    fileId: string,
    ability: AppAbility,
    tx: Prisma.TransactionClient,
  ) {
    const receipt = await tx.jobOrderReceipt.findUnique({
      where: { fileId },
      include: { jobOrder: true },
    });
    return (
      !!receipt && ability.can('read', subject('JobOrder', receipt.jobOrder))
    );
  }

  async list(jobOrderId: string) {
    await this.requireOrder(this.prisma, jobOrderId);
    const rows = await this.prisma.jobOrderReceipt.findMany({
      where: { jobOrderId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: receiptInclude,
    });
    return rows.map(receiptView);
  }

  async attach(jobOrderId: string, fileIds: string[]) {
    const tx = this.audit.getTransaction();
    const actorId = this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
    const status = await this.lockOrder(tx, jobOrderId);
    if (status === 'CANCELLED') throw locked();
    // Consistent lock order also prevents deadlocks across batches on different orders.
    for (const fileId of [...fileIds].sort()) {
      await this.files.lockForAttachment(tx, fileId, category, actorId);
    }
    const created = await tx.jobOrderReceipt.createManyAndReturn({
      data: fileIds.map((fileId) => ({
        jobOrderId,
        fileId,
        uploadedById: actorId,
      })),
      include: receiptInclude,
    });
    const byFile = new Map(
      created.map((row) => [row.fileId, receiptView(row)]),
    );
    const value = fileIds.map((fileId) => {
      const receipt = byFile.get(fileId);
      if (!receipt)
        throw new Error('The receipt was not returned after attachment.');
      return receipt;
    });
    return {
      value,
      audit: {
        entityType: 'JobOrder',
        entityId: jobOrderId,
        actorId,
        after: { receipts: value },
      },
    };
  }

  async remove(jobOrderId: string, receiptId: string) {
    const tx = this.audit.getTransaction();
    const actorId = this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
    const status = await this.lockOrder(tx, jobOrderId);
    if (isLocked(status)) throw locked();
    const receipt = await tx.jobOrderReceipt.findUnique({
      where: { id: receiptId, jobOrderId },
      include: receiptInclude,
    });
    if (!receipt) throw new NotFoundException();
    // Releasing the reference lets the existing orphan job remove the stored upload.
    await tx.jobOrderReceipt.delete({ where: { id: receiptId } });
    return {
      value: undefined,
      audit: {
        entityType: 'JobOrder',
        entityId: jobOrderId,
        actorId,
        before: { receipt: receiptView(receipt) },
      },
    };
  }

  private async requireOrder(tx: Prisma.TransactionClient, id: string) {
    const order = await tx.jobOrder.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!order) throw new NotFoundException();
    return order.status;
  }

  private async lockOrder(tx: Prisma.TransactionClient, id: string) {
    // Serialize receipt writes with lifecycle transitions before inspecting the status.
    await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${id}::uuid FOR UPDATE`;
    return this.requireOrder(tx, id);
  }
}

function locked() {
  return new ApiException(422, 'JOB_ORDER_LOCKED', {
    message:
      'Receipts cannot be changed for this job order in its current state.',
  });
}
