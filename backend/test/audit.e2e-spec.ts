import 'reflect-metadata';
import { Controller, Inject, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { Audit } from '#src/audit/audit.decorator.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditModule } from '#src/audit/audit.module.js';
import { AuditService } from '#src/audit/audit.service.js';
import { Public } from '#src/common/route-metadata.js';
import { configureApp } from '#src/configure-app.js';
import { PrismaClient } from '#src/generated/prisma/client.js';

@Controller('test-audit')
class FixtureAuditController {
  constructor(@Inject(AuditService) private readonly audit: AuditService) {}

  @Post('commit')
  @Public()
  @Audit('lookup.created')
  async commit(): Promise<AuditedResult<{ id: string }>> {
    const record = await this.audit.getTransaction().lookupValue.create({
      data: {
        type: 'DEPARTMENT',
        name: 'Audit Fixture',
        nameKey: 'audit fixture',
      },
    });
    return {
      value: { id: record.id },
      audit: {
        entityType: 'Lookup',
        entityId: record.id,
        after: { name: record.name },
      },
    };
  }

  @Post('rollback')
  @Public()
  @Audit('lookup.created')
  async rollback(): Promise<never> {
    const tx = this.audit.getTransaction();
    const record = await tx.lookupValue.create({
      data: { type: 'DEPARTMENT', name: 'Rolled Back', nameKey: 'rolled back' },
    });
    await this.audit.record(tx, {
      action: 'lookup.rollback-fixture',
      entityType: 'Lookup',
      entityId: record.id,
    });
    throw new Error('Fixture transaction failed');
  }
}

describe('TC-AUD-01 transactional audit logging', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule, AuditModule],
      controllers: [FixtureAuditController],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaClient);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('commits the audited mutation and its audit row together', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/test-audit/commit')
      .set('X-Request-Id', 'audit-commit')
      .expect(201);
    const record = await prisma.lookupValue.findFirstOrThrow({
      where: { nameKey: 'audit fixture' },
    });
    expect(response.body).toEqual({ data: { id: record.id } });
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: record.id },
    });
    expect(entry).toMatchObject({
      action: 'lookup.created',
      entityType: 'Lookup',
      requestId: 'audit-commit',
      changes: { name: { from: null, to: 'Audit Fixture' } },
    });
  });

  it('rolls back both writes when the audited handler fails', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/test-audit/rollback')
      .set('X-Request-Id', 'audit-rollback')
      .expect(500);
    expect(
      await prisma.lookupValue.count({ where: { nameKey: 'rolled back' } }),
    ).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { requestId: 'audit-rollback' } }),
    ).toBe(0);
  });
});
