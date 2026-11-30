import 'reflect-metadata';
import { subject } from '@casl/ability';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { appConfig } from '#src/config/app-config.js';
import { configureApp } from '#src/configure-app.js';
import { FileOwnerRegistry } from '#src/files/file-owner.registry.js';
import { FilesService } from '#src/files/files.service.js';
import { OrphanUploadCleanupJob } from '#src/files/orphan-upload-cleanup.job.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { FileCategory, UserRole } from '#src/generated/prisma/client.js';
import { createDriver } from './factories/driver.factory.js';
import { createUser } from './factories/user.factory.js';
import { dataOf, errorOf } from './response-body.js';

const route = '/api/v1/files';
const origin = 'http://localhost:3000';
const password = 'fixture-upload-test-password';
const driverId = 'ba683d35-e73a-4a27-8ed7-7a613621cd4a';
const otherDriverId = 'beba4219-ef68-48c1-b542-25b288899596';
const day = 86_400_000;
const references = new Map<string, string>();

let app: NestExpressApplication;
let prisma: PrismaClient;
let uploads: string;
let photo: Buffer;
type Login = Awaited<ReturnType<typeof signIn>>;
let driver: Login;
let otherDriver: Login;
let fleet: Login;
let viewer: Login;

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), 'vms-file-tests-'));
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(appConfig.KEY)
    .useValue({ ...appConfig(), uploadsDir: uploads })
    .compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaClient);
  app.get(FileOwnerRegistry).register('ODOMETER_PHOTO', {
    isReferenced: (id) => Promise.resolve(references.has(id)),
    canRead: (id, ability) => {
      const owner = references.get(id);
      return Promise.resolve(
        !!owner &&
          ability.can('read', subject('Checklist', { driverId: owner })),
      );
    },
  });
  photo = await sharp({
    create: { width: 640, height: 480, channels: 3, background: '#cccccc' },
  })
    .png()
    .toBuffer();
  const passwordHash = await hash(password, { type: argon2id });
  driver = await signIn('DRIVER', passwordHash, driverId);
  otherDriver = await signIn('DRIVER', passwordHash, otherDriverId);
  fleet = await signIn('FLEET_OFFICER', passwordHash);
  viewer = await signIn('VIEWER', passwordHash);
}, 20_000);

afterAll(async () => {
  await app.close();
  if (uploads) await rm(uploads, { recursive: true, force: true });
});

it('refuses renamed files and content mismatches (TC-FILE-01)', async () => {
  const response = await upload(
    fleet,
    'COMPLIANCE_DOCUMENT',
    Buffer.from('MZ synthetic fixture'),
    'renewal.pdf',
  ).expect(422);
  expect(errorOf(response.body).code).toBe('FILE_TYPE_NOT_ALLOWED');
  const html = await upload(
    fleet,
    'COMPLIANCE_DOCUMENT',
    Buffer.from('<html></html>'),
    'renewal.pdf',
  ).expect(422);
  expect(errorOf(html.body).code).toBe('FILE_TYPE_NOT_ALLOWED');
  const svg = await upload(
    driver,
    'ODOMETER_PHOTO',
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    'photo.png',
  ).expect(422);
  expect(errorOf(svg.body).code).toBe('FILE_TYPE_NOT_ALLOWED');
});

it('enforces the category and transport size limits (TC-FILE-01)', async () => {
  const category = await upload(
    fleet,
    'COMPLIANCE_DOCUMENT',
    Buffer.alloc(5 * 1024 * 1024 + 1),
    'large.pdf',
  ).expect(422);
  expect(errorOf(category.body).code).toBe('FILE_TOO_LARGE');
  const limit = await upload(
    driver,
    'ODOMETER_PHOTO',
    Buffer.alloc(10 * 1024 * 1024 + 1),
    'large.png',
  ).expect(422);
  expect(errorOf(limit.body).code).toBe('FILE_TOO_LARGE');
});

it('requires a session, CSRF token, and a grant for the selected category', async () => {
  await request(app.getHttpServer())
    .post(route)
    .field('category', 'ODOMETER_PHOTO')
    .attach('file', photo, 'trip.png')
    .expect(401);
  await request(app.getHttpServer())
    .post(route)
    .set('Cookie', driver.cookie)
    .field('category', 'ODOMETER_PHOTO')
    .attach('file', photo, 'trip.png')
    .expect(403);
  await upload(viewer, 'ODOMETER_PHOTO', photo, 'trip.png').expect(403);
  await upload(driver, 'LICENSE_IMAGE', photo, 'license.png').expect(403);
  await upload(fleet, 'LICENSE_IMAGE', photo, 'license.png').expect(201);
});

it('streams originals and thumbnails only through the owning-record permission (TC-FILE-02)', async () => {
  const response = await upload(
    driver,
    'ODOMETER_PHOTO',
    photo,
    'trip.png',
  ).expect(201);
  expect(dataOf(response.body)).toMatchObject({
    id: expect.any(String) as string,
    category: 'ODOMETER_PHOTO',
    originalName: 'trip.png',
    mimeType: 'image/png',
    sizeBytes: photo.length,
    hasThumbnail: true,
  });
  expect(dataOf(response.body)).not.toHaveProperty('storageKey');
  const { id } = dataOf(response.body) as { id: string };
  const filePath = `${route}/${id}`;
  await request(app.getHttpServer()).get(filePath).expect(401);
  await download(driver, filePath).expect(404);
  await download(driver, `${filePath}/thumbnail`).expect(404);

  await prisma.$transaction((tx) =>
    app
      .get(FilesService)
      .lockForAttachment(tx, id, 'ODOMETER_PHOTO', driver.userId),
  );
  references.set(id, driverId);
  await expect(
    prisma.$transaction((tx) =>
      app
        .get(FilesService)
        .lockForAttachment(tx, id, 'ODOMETER_PHOTO', driver.userId),
    ),
  ).rejects.toMatchObject({ code: 'FILE_CATEGORY_MISMATCH' });
  await expect(
    prisma.$transaction((tx) =>
      app
        .get(FilesService)
        .lockForAttachment(tx, id, 'LICENSE_IMAGE', driver.userId),
    ),
  ).rejects.toMatchObject({ code: 'FILE_CATEGORY_MISMATCH' });
  await download(otherDriver, filePath).expect(404);
  await download(otherDriver, `${filePath}/thumbnail`).expect(404);
  const original = await download(driver, filePath)
    .expect('Content-Type', 'application/octet-stream')
    .expect('Content-Disposition', /attachment; filename="trip.png"/)
    .expect('X-Content-Type-Options', 'nosniff')
    .expect('Cache-Control', 'private, no-store')
    .expect(200);
  expect(original.body).toEqual(photo);
  const thumbnail = await download(driver, `${filePath}/thumbnail`)
    .expect('Content-Type', 'image/jpeg')
    .expect('X-Content-Type-Options', 'nosniff')
    .expect(200);
  expect(await sharp(thumbnail.body as Buffer).metadata()).toMatchObject({
    width: 320,
    height: 240,
  });
});

it('deletes only unreferenced originals and thumbnails older than 24 hours', async () => {
  const now = new Date();
  const orphan = await savedPhoto(
    'orphan.png',
    new Date(now.getTime() - day - 1),
  );
  const fresh = await savedPhoto('fresh.png', new Date(now.getTime() - day));
  const attached = await savedPhoto(
    'attached.png',
    new Date(now.getTime() - day - 1),
  );
  references.set(attached.id, driverId);
  const cron = app.get(SchedulerRegistry).getCronJob('orphan-upload-cleanup');
  expect(cron.cronTime.source).toBe('0 30 3 * * *');
  expect(cron.cronTime.timeZone).toBe('Asia/Manila');

  await expect(app.get(OrphanUploadCleanupJob).run(now)).resolves.toBe('DONE');
  await expect(
    prisma.file.findUnique({ where: { id: orphan.id } }),
  ).resolves.toBeNull();
  await expect(stat(join(uploads, orphan.storageKey))).rejects.toMatchObject({
    code: 'ENOENT',
  });
  if (!orphan.thumbnailKey) throw new Error('Expected a thumbnail');
  await expect(stat(join(uploads, orphan.thumbnailKey))).rejects.toMatchObject({
    code: 'ENOENT',
  });
  await expect(
    prisma.file.findUnique({ where: { id: fresh.id } }),
  ).resolves.toMatchObject({ id: fresh.id });
  await expect(readFile(join(uploads, attached.storageKey))).resolves.toEqual(
    photo,
  );
});

async function signIn(
  role: UserRole,
  passwordHash: string,
  fixtureDriverId?: string,
) {
  if (fixtureDriverId) await createDriver(prisma, { id: fixtureDriverId });
  const user = await createUser(prisma, {
    role,
    passwordHash,
    ...(fixtureDriverId && { driver: { connect: { id: fixtureDriverId } } }),
  });
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .set('Origin', origin)
    .send({ username: user.username, password })
    .expect(200);
  const cookie = (
    response.headers['set-cookie'] as unknown as string[]
  )[0].split(';')[0];
  return {
    cookie,
    csrfToken: (dataOf(response.body) as { csrfToken: string }).csrfToken,
    userId: user.id,
  };
}

function upload(
  account: Login,
  category: FileCategory,
  bytes: Buffer,
  fileName: string,
) {
  return request(app.getHttpServer())
    .post(route)
    .set('Cookie', account.cookie)
    .set('X-CSRF-Token', account.csrfToken)
    .field('category', category)
    .attach('file', bytes, fileName);
}

function download(account: Login, path: string) {
  return request(app.getHttpServer()).get(path).set('Cookie', account.cookie);
}

async function savedPhoto(name: string, createdAt: Date) {
  const response = await upload(driver, 'ODOMETER_PHOTO', photo, name).expect(
    201,
  );
  return prisma.file.update({
    where: { id: (dataOf(response.body) as { id: string }).id },
    data: { createdAt },
  });
}
