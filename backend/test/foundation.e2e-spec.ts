import 'reflect-metadata';
import { ForbiddenError, subject } from '@casl/ability';
import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { mkdir, mkdtemp, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppModule } from '#src/app.module.js';
import { AbilityFactory } from '#src/authz/ability.factory.js';
import { Public } from '#src/common/route-metadata.js';
import { appConfig } from '#src/config/app-config.js';
import { configureApp } from '#src/configure-app.js';
import { getTestDatabaseUrl } from './setup-database.js';

const bodySchema = z.strictObject({ name: z.string().min(1) });

@Controller('test-foundation')
class FoundationController {
  @Post()
  @Public()
  create(
    @Body({ schema: bodySchema }) value: z.infer<typeof bodySchema>,
  ): object {
    return value;
  }

  @Get('list')
  @Public()
  list(): object {
    return {
      items: [{ name: 'Example' }],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    };
  }

  @Post('no-content')
  @Public()
  @HttpCode(204)
  noContent(): void {}

  @Get('unexpected')
  @Public()
  getUnexpected(): never {
    throw new Error('private failure details');
  }

  @Get('undeclared')
  getUndeclared(): object {
    return { protected: true };
  }

  @Get('self-approval')
  @Public()
  getSelfApproval(): void {
    const ability = new AbilityFactory().createForUser({
      id: 'test-approver',
      role: 'ADMIN',
      canApproveJobOrders: true,
      isActive: true,
    });
    ForbiddenError.from(ability).throwUnlessCan(
      'approve',
      subject('JobOrder', { submittedById: 'test-approver' }),
    );
  }
}

describe('backend foundation', () => {
  let app: NestExpressApplication;
  let uploads: string;

  it('returns a forbidden envelope with the self-approval reason', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/test-foundation/self-approval')
      .set('X-Request-Id', 'approval-test')
      .expect(403, {
        error: {
          code: 'FORBIDDEN',
          message: 'Another approver must approve this job order',
          details: [],
          requestId: 'approval-test',
        },
      });
  });

  beforeAll(async () => {
    uploads = await mkdtemp(join(tmpdir(), 'ignition-health-'));
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [FoundationController],
    })
      .overrideProvider(appConfig.KEY)
      .useValue({
        databaseUrl: getTestDatabaseUrl(),
        mode: 'test',
        origin: 'http://localhost:3000',
        uploadsDir: uploads,
        logLevel: 'silent',
        mail: { port: 587, secure: false },
      })
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await rmdir(uploads).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT')
        throw error;
    });
  });

  it('serves unwrapped public health responses', async () => {
    await request(app.getHttpServer())
      .get('/api/health/live')
      .expect('Strict-Transport-Security', /^max-age=31536000/)
      .expect('X-Content-Type-Options', 'nosniff')
      .expect('X-Frame-Options', 'SAMEORIGIN')
      .expect(200, { status: 'ok' });
    await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect(200, { status: 'ok' });
  });

  it('fails readiness when the uploads directory is missing', async () => {
    await rmdir(uploads);
    try {
      await request(app.getHttpServer())
        .get('/api/health/ready')
        .set('X-Request-Id', 'readiness-test')
        .expect(503, {
          error: {
            code: 'NOT_READY',
            message: 'The service is not ready.',
            details: [],
            requestId: 'readiness-test',
          },
        });
      await request(app.getHttpServer())
        .get('/api/health/live')
        .expect(200, { status: 'ok' });
    } finally {
      await mkdir(uploads);
    }
  });

  it('wraps successful single-item responses', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/test-foundation')
      .send({ name: 'Example' })
      .expect(201, { data: { name: 'Example' } });
  });

  it('wraps paginated responses', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/test-foundation/list')
      .expect(200, {
        data: [{ name: 'Example' }],
        meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
      });
  });

  it('leaves a 204 response empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/test-foundation/no-content')
      .expect(204, '');
  });

  it('returns field errors and echoes the request id', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/test-foundation')
      .set('X-Request-Id', 'validation-test')
      .send({ name: '' })
      .expect('X-Request-Id', 'validation-test')
      .expect(400);
    expect(response.body).toEqual({
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Some fields are invalid.',
        details: [{ field: 'name', message: expect.any(String) as string }],
        requestId: 'validation-test',
      },
    });
  });

  it('wraps malformed JSON errors and echoes the request id', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/test-foundation')
      .set('X-Request-Id', 'malformed-test')
      .set('Content-Type', 'application/json')
      .send('{')
      .expect('X-Request-Id', 'malformed-test')
      .expect(400, {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Some fields are invalid.',
          details: [],
          requestId: 'malformed-test',
        },
      });
  });

  it('rejects a JSON request above the body size limit', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/test-foundation')
      .send({ name: 'a'.repeat(1024 * 1024) })
      .expect(413);
  });

  it('returns not-found errors with a generated request id', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/missing')
      .expect(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'The requested resource was not found.',
        details: [],
        requestId: response.header['x-request-id'],
      },
    });
    expect(response.header['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns a generic error when a handler throws unexpectedly', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/test-foundation/unexpected')
      .set('X-Request-Id', 'unexpected-test')
      .expect(500, {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong.',
          details: [],
          requestId: 'unexpected-test',
        },
      });
  });

  it('rejects a route with no public declaration', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/test-foundation/undeclared')
      .expect(401);
  });
});
