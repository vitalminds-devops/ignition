import 'reflect-metadata';
import { Controller, Inject, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { buildAuditDiff } from '#src/audit/audit-diff.js';
import { Audit } from '#src/audit/audit.decorator.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditModule } from '#src/audit/audit.module.js';
import { AuditService } from '#src/audit/audit.service.js';
import { Public } from '#src/common/route-metadata.js';
import { configureApp } from '#src/configure-app.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { createSession } from './factories/session.factory.js';
import { createDriver } from './factories/driver.factory.js';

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
    await app.close();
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

  it('TC-40.1–5 lists Admin-only filtered entries and record history with masked changes', async () => {
    const admin = await createSession(app, 'ADMIN');
    const viewer = await createSession(app, 'VIEWER');
    const driver = await createDriver(prisma);
    await prisma.auditLog.createMany({
      data: ['TEST-00001983', 'TEST-00001984'].map((licenseNumber, index) => ({
        action: 'driver.updated',
        entityType: 'Driver',
        entityId: driver.id,
        actorId: admin.id,
        changes: buildAuditDiff(
          { licenseNumber: 'TEST-00001982' },
          { licenseNumber },
        ),
        createdAt: new Date(Date.UTC(2026, 11, 1, 16, index)),
      })),
    });
    const path = '/api/v1/audit-logs';
    const query = {
      actorId: admin.id,
      entityType: 'Driver',
      entityId: driver.id,
      action: 'driver.updated',
      pageSize: 1,
      from: '2026-12-02',
      to: '2026-12-02',
    };
    const response = await request(app.getHttpServer())
      .get(path)
      .set('Cookie', admin.Cookie)
      .query(query)
      .expect(200);
    expect(response.body).toMatchObject({
      data: [
        {
          actor: { id: admin.id, name: 'Test User' },
          entityType: 'Driver',
          entityId: driver.id,
          action: 'driver.updated',
          changes: { licenseNumber: { from: '••••1982', to: '••••1984' } },
        },
      ],
      meta: { totalItems: 2, totalPages: 2, pageSize: 1, page: 1 },
    });
    const history = await request(app.getHttpServer())
      .get(`/api/v1/drivers/${driver.id}/history`)
      .set('Cookie', admin.Cookie)
      .expect(200);
    expect(history.body).toMatchObject({
      data: [
        { description: 'Changed license number from ••••1982 to ••••1984' },
        { action: 'driver.updated' },
      ],
    });
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', viewer.Cookie)
      .expect(403);
    await request(app.getHttpServer()).get(path).expect(401);
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', admin.Cookie)
      .query({ from: '2000-01-01', to: '2000-01-01' })
      .expect(200, {
        data: [],
        meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
      });
    await request(app.getHttpServer())
      .patch(path)
      .set('Cookie', admin.Cookie)
      .expect(404);
    await request(app.getHttpServer())
      .delete(path)
      .set('Cookie', admin.Cookie)
      .expect(404);
  });

  it('records a profile edit with the request ID and masked before and after values', async () => {
    const officer = await createSession(app, 'FLEET_OFFICER');
    await request(app.getHttpServer())
      .patch('/api/v1/auth/profile')
      .set('Cookie', officer.Cookie)
      .set('X-CSRF-Token', officer['X-CSRF-Token'])
      .set('X-Request-Id', 'tc-40-profile-edit')
      .send({ firstName: 'Example' })
      .expect(200);
    const [audit] = await prisma.auditLog.findMany({
      where: { requestId: 'tc-40-profile-edit' },
    });
    expect(audit).toMatchObject({
      action: 'user.profile_updated',
      entityType: 'User',
      entityId: officer.id,
      actorId: officer.id,
      changes: { firstName: { from: '••••', to: '••••mple' } },
    });
  });
});
