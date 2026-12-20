import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Mechanic, Prisma } from '#src/generated/prisma/client.js';
import type {
  CreateInput,
  ListQuery,
  UpdateInput,
} from './mechanics.schemas.js';

@Injectable()
export class MechanicsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly cls: ClsService,
  ) {}

  async list({ q, isActive, page, pageSize, sort }: ListQuery) {
    const search = q
      ? { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const }
      : undefined;
    const where: Prisma.MechanicWhereInput = {
      isActive,
      OR: search
        ? [{ firstName: search }, { middleName: search }, { lastName: search }]
        : undefined,
    };
    const [field, direction] = sort.split(':') as ['lastName', 'asc' | 'desc'];
    const [items, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.mechanic.findMany({
          where,
          orderBy: [{ [field]: direction }, { id: 'asc' }],
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.mechanic.count({ where }),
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
    const record = await db.mechanic.findUnique({ where: { id } });
    if (!record) throw new NotFoundException();
    return record;
  }

  async create(input: CreateInput) {
    const tx = this.audit.getTransaction();
    const after = await tx.mechanic.create({ data: input });
    return this.audited(after);
  }

  async update(id: string, input: UpdateInput) {
    const tx = this.audit.getTransaction();
    const before = await this.get(id, tx);
    const after = await tx.mechanic.update({
      where: { id },
      data: input,
    });
    return this.audited(after, before);
  }

  private audited(after: Mechanic, before?: Mechanic): AuditedResult<Mechanic> {
    return {
      value: after,
      audit: {
        entityType: 'Mechanic',
        entityId: after.id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before,
        after,
      },
    };
  }
}
