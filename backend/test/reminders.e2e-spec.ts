import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { argon2id, hash } from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '#src/app.module.js';
import { CLOCK } from '#src/common/clock.js';
import { configureApp } from '#src/configure-app.js';
import type { User, UserRole, Vehicle } from '#src/generated/prisma/client.js';
import type { ComplianceType } from '#src/generated/prisma/enums.js';
import { MAIL_SENDER, SmtpMailSender } from '#src/mail/mail-sender.js';
import type { MailMessage, MailSender } from '#src/mail/mail-sender.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import {
  DIGEST_RETRY_DELAYS,
  ReminderDigestJob,
} from '#src/reminders/reminder-digest.job.js';
import { createDriver } from './factories/driver.factory.js';
import { createFile } from './factories/file.factory.js';
import { createUser } from './factories/user.factory.js';
import { createCompanyVehicle } from './factories/vehicle.factory.js';
import { dataOf } from './response-body.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const api = '/api/v1';
const origin = 'http://localhost:3000';
const password = 'example-current-password-42';
// Noon in Manila on 30 Nov 2026.
const NOW = new Date('2026-11-30T04:00:00.000Z');
let app: NestExpressApplication;
let passwordHash: string;
let uploader: User;

beforeAll(async () => {
  passwordHash = await hash(password, { type: argon2id });
  uploader = await createUser(prisma);
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function start({
  now = NOW,
  mail,
}: { now?: Date; mail?: MailSender } = {}): Promise<void> {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CLOCK)
    .useValue(() => now)
    .overrideProvider(DIGEST_RETRY_DELAYS)
    .useValue([0, 0]);
  if (mail) builder = builder.overrideProvider(MAIL_SENDER).useValue(mail);
  app = (
    await builder.compile()
  ).createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
}

function http(): ReturnType<typeof request> {
  return request(app.getHttpServer());
}

async function sessionFor(
  role: UserRole,
): Promise<{ Cookie: string; 'X-CSRF-Token': string }> {
  const user = await createUser(prisma, { role, passwordHash });
  const response = await http()
    .post(api + '/auth/login')
    .set('Origin', origin)
    .send({ username: user.username, password })
    .expect(200);
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Sign-in response did not include a session cookie.');
  const { csrfToken } = dataOf(response.body) as { csrfToken: string };
  return { Cookie: cookies[0].split(';')[0], 'X-CSRF-Token': csrfToken };
}

async function addPeriod(
  vehicle: Vehicle,
  type: ComplianceType,
  startDate: string,
  endDate: string,
): Promise<void> {
  const file = await createFile(prisma, uploader.id, {
    category: 'COMPLIANCE_DOCUMENT',
  });
  await prisma.compliancePeriod.create({
    data: {
      vehicleId: vehicle.id,
      type,
      referenceNumber: 'REF-' + randomUUID().slice(0, 6),
      startDate: new Date(startDate + 'T00:00:00Z'),
      endDate: new Date(endDate + 'T00:00:00Z'),
      documentFileId: file.id,
    },
  });
}

/** A vehicle whose registration expires on 10 Dec 2026 and insurance on 28 Nov 2026. */
async function dueVehicle(
  overrides: { hasTopLoad?: boolean } = {},
): Promise<Vehicle> {
  const vehicle = await createCompanyVehicle(prisma, {
    brand: 'Due ' + randomUUID().slice(0, 6),
    ...overrides,
  });
  await addPeriod(vehicle, 'REGISTRATION', '2025-12-11', '2026-12-10');
  await addPeriod(vehicle, 'INSURANCE', '2025-11-29', '2026-11-28');
  return vehicle;
}

function capturingSender(): MailSender & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { sent, send: (message) => Promise.resolve(void sent.push(message)) };
}

interface ReminderBody {
  kind: string;
  status: string;
  dueDate: string;
  daysLeft: number;
  vehicle: { id: string } | null;
  driver: { id: string; name: string } | null;
}

describe('reminders API', () => {
  it('lists expiring and expired items and counts them (TC-13.1)', async () => {
    await start();
    const vehicle = await dueVehicle();
    const healthy = await createCompanyVehicle(prisma);
    await addPeriod(healthy, 'REGISTRATION', '2026-06-01', '2027-05-31');
    await addPeriod(healthy, 'INSURANCE', '2026-06-01', '2027-05-31');
    const disposed = await createCompanyVehicle(prisma, {
      manualStatus: 'DISPOSED',
      manualStatusReason: 'Sold',
    });
    await addPeriod(disposed, 'REGISTRATION', '2025-01-01', '2025-12-31');

    const viewer = await sessionFor('VIEWER');
    const list = await http()
      .get(api + '/reminders')
      .set(viewer)
      .query({ pageSize: 100 })
      .expect(200);
    const items = (dataOf(list.body) as ReminderBody[]).filter(
      (item) => item.vehicle?.id === vehicle.id,
    );
    expect(items).toEqual([
      expect.objectContaining({
        kind: 'INSURANCE',
        status: 'EXPIRED',
        dueDate: '2026-11-28',
        daysLeft: -2,
      }),
      expect.objectContaining({
        kind: 'REGISTRATION',
        status: 'EXPIRING_SOON',
        dueDate: '2026-12-10',
        daysLeft: 10,
      }),
    ]);
    const ids = (dataOf(list.body) as ReminderBody[]).map(
      (item) => item.vehicle?.id,
    );
    expect(ids).not.toContain(healthy.id);
    expect(ids).not.toContain(disposed.id);

    const expired = await http()
      .get(api + '/reminders')
      .set(viewer)
      .query({ status: 'EXPIRED', kind: 'INSURANCE', pageSize: 100 })
      .expect(200);
    expect(
      (dataOf(expired.body) as ReminderBody[]).every(
        (item) => item.status === 'EXPIRED' && item.kind === 'INSURANCE',
      ),
    ).toBe(true);

    const summary = await http()
      .get(api + '/reminders/summary')
      .set(viewer)
      .expect(200);
    const counts = dataOf(summary.body) as {
      expiringSoon: number;
      expired: number;
      total: number;
    };
    expect(counts.total).toBe(counts.expiringSoon + counts.expired);
    expect(counts.total).toBeGreaterThanOrEqual(2);
    const me = await http()
      .get(api + '/auth/me')
      .set(viewer)
      .expect(200);
    expect(dataOf(me.body)).toMatchObject({
      counts: { expiringItems: counts.total },
    });
  });

  it('lists top load only where the vehicle has one (TC-46.2, TC-46.4)', async () => {
    await start();
    const withTopLoad = await dueVehicle({ hasTopLoad: true });
    await addPeriod(withTopLoad, 'TOP_LOAD', '2025-12-06', '2026-12-05');
    const turnedOff = await dueVehicle();
    await addPeriod(turnedOff, 'TOP_LOAD', '2025-12-06', '2026-12-05');

    const viewer = await sessionFor('VIEWER');
    const list = await http()
      .get(api + '/reminders')
      .set(viewer)
      .query({ kind: 'TOP_LOAD', pageSize: 100 })
      .expect(200);
    const items = dataOf(list.body) as ReminderBody[];
    expect(items).toContainEqual(
      expect.objectContaining({
        kind: 'TOP_LOAD',
        status: 'EXPIRING_SOON',
        dueDate: '2026-12-05',
        daysLeft: 5,
        vehicle: expect.objectContaining({ id: withTopLoad.id }) as unknown,
      }),
    );
    expect(items.map((item) => item.vehicle?.id)).not.toContain(turnedOff.id);
  });

  it('lists licenses of active drivers that are expiring or expired (TC-13.1, BR-12)', async () => {
    await start();
    const expiring = await createDriver(prisma, {
      firstName: 'Lisa',
      lastName: 'Expiring',
      licenseExpiresOn: new Date('2026-12-05T00:00:00Z'),
    });
    const expired = await createDriver(prisma, {
      licenseExpiresOn: new Date('2026-11-29T00:00:00Z'),
    });
    const inactive = await createDriver(prisma, {
      isActive: false,
      licenseExpiresOn: new Date('2026-11-29T00:00:00Z'),
    });
    const valid = await createDriver(prisma);

    const viewer = await sessionFor('VIEWER');
    const list = await http()
      .get(api + '/reminders')
      .set(viewer)
      .query({ kind: 'DRIVER_LICENSE', pageSize: 100 })
      .expect(200);
    const items = dataOf(list.body) as ReminderBody[];
    expect(items).toEqual(
      expect.arrayContaining([
        {
          kind: 'DRIVER_LICENSE',
          status: 'EXPIRING_SOON',
          dueDate: '2026-12-05',
          daysLeft: 5,
          vehicle: null,
          driver: { id: expiring.id, name: 'Lisa Expiring' },
          recordId: expiring.id,
        },
        expect.objectContaining({
          status: 'EXPIRED',
          daysLeft: -1,
          recordId: expired.id,
        }),
      ]),
    );
    const ids = items.map((item) => item.driver?.id);
    expect(ids).not.toContain(inactive.id);
    expect(ids).not.toContain(valid.id);
  });

  it('keeps reminders from Drivers and signed-out users', async () => {
    await start();
    await http()
      .get(api + '/reminders')
      .expect(401);
    const driver = await sessionFor('DRIVER');
    await http()
      .get(api + '/reminders')
      .set(driver)
      .expect(403);
    await http()
      .get(api + '/reminders/summary')
      .set(driver)
      .expect(403);
    const me = await http()
      .get(api + '/auth/me')
      .set(driver)
      .expect(200);
    expect(dataOf(me.body)).toMatchObject({ counts: { expiringItems: 0 } });
  });
});

describe('daily digest', () => {
  it('emails one digest to active Admins and Fleet Officers with an email (TC-13.2)', async () => {
    const mail = capturingSender();
    await start({ mail });
    const vehicle = await dueVehicle();
    const topLoad = await dueVehicle({ hasTopLoad: true });
    await addPeriod(topLoad, 'TOP_LOAD', '2025-12-06', '2026-12-05');
    const driver = await createDriver(prisma, {
      firstName: 'Dina',
      lastName: 'Digest',
      licenseExpiresOn: new Date('2026-12-03T00:00:00Z'),
    });
    const suffix = randomUUID().slice(0, 8);
    await createUser(prisma, {
      role: 'ADMIN',
      email: `admin-${suffix}@example.test`,
    });
    await createUser(prisma, {
      role: 'FLEET_OFFICER',
      email: `fleet-${suffix}@example.test`,
    });
    await createUser(prisma, {
      role: 'FLEET_OFFICER',
      email: `gone-${suffix}@example.test`,
      isActive: false,
    });
    await createUser(prisma, {
      role: 'VIEWER',
      email: `viewer-${suffix}@example.test`,
    });

    await expect(app.get(ReminderDigestJob).run()).resolves.toBe('SENT');
    expect(mail.sent).toHaveLength(1);
    const [message] = mail.sent;
    expect(message.to).toEqual(
      expect.arrayContaining([
        `admin-${suffix}@example.test`,
        `fleet-${suffix}@example.test`,
      ]),
    );
    expect(message.to).not.toContain(`gone-${suffix}@example.test`);
    expect(message.to).not.toContain(`viewer-${suffix}@example.test`);
    expect(message.text).toContain(
      `${vehicle.plateNumber} ${vehicle.brand} L300: Expires in 10 days (10 Dec 2026)`,
    );
    expect(message.text).toContain(
      `${origin}/vehicles/${vehicle.id}?tab=compliance`,
    );
    expect(message.text).toContain('Top load');
    expect(message.text).toContain(
      `${topLoad.plateNumber} ${topLoad.brand} L300: Expires in 5 days (5 Dec 2026)`,
    );
    // BR-13: the driver's name and dates, never the license number.
    expect(message.text).toContain(
      `Dina Digest license: Expires in 3 days (3 Dec 2026) ${origin}/drivers/${driver.id}`,
    );
    expect(message.text).not.toContain(driver.licenseNumber);

    const admin = await sessionFor('ADMIN');
    const settings = await http()
      .get(api + '/settings')
      .set(admin)
      .expect(200);
    expect(dataOf(settings.body)).toMatchObject({
      lastReminderRun: {
        runDate: '2026-11-30',
        status: 'SENT',
        attempts: 1,
        lastError: null,
      },
    });
  });

  it('sends nothing when nothing is due (TC-13.3)', async () => {
    const mail = capturingSender();
    // Long before any period in this suite starts, so every vehicle is Missing or Upcoming.
    await start({ now: new Date('2020-01-01T04:00:00.000Z'), mail });
    await dueVehicle();
    await expect(app.get(ReminderDigestJob).run()).resolves.toBe(
      'NOTHING_TO_SEND',
    );
    expect(mail.sent).toHaveLength(0);
  });

  it('records a failed send, keeps in-app reminders working, and retries on the next tick (TC-13.4, TC-JOB-01)', async () => {
    const failing: MailSender = {
      send: () => Promise.reject(new Error('SMTP down')),
    };
    const day = new Date('2026-11-29T04:00:00.000Z');
    await start({ now: day, mail: failing });
    await dueVehicle();
    await createUser(prisma, {
      role: 'FLEET_OFFICER',
      email: `retry-${randomUUID().slice(0, 8)}@example.test`,
    });
    await expect(app.get(ReminderDigestJob).run(day)).resolves.toBe('FAILED');
    const viewer = await sessionFor('VIEWER');
    await http()
      .get(api + '/reminders/summary')
      .set(viewer)
      .expect(200);
    await app.close();

    const mail = capturingSender();
    await start({ now: day, mail });
    await expect(app.get(ReminderDigestJob).run(day)).resolves.toBe('SENT');
    const run = await prisma.jobRun.findFirstOrThrow({
      where: {
        jobName: 'reminder-digest',
        runDate: new Date('2026-11-29T00:00:00Z'),
      },
    });
    expect(run).toMatchObject({ status: 'SENT', attempts: 2, lastError: null });
  });

  it('sends at 18:00 when a later send time was saved earlier (TC-13.5)', async () => {
    const mail = capturingSender();
    // 18:00 in Manila.
    await start({ now: new Date('2026-11-26T10:00:00.000Z'), mail });
    await dueVehicle();
    await createUser(prisma, {
      role: 'ADMIN',
      email: `late-${randomUUID().slice(0, 8)}@example.test`,
    });
    await prisma.systemSettings.deleteMany();
    await prisma.systemSettings.create({ data: { reminderSendTime: '20:00' } });
    try {
      await app.get(ReminderDigestJob).tick();
    } finally {
      await prisma.systemSettings.deleteMany();
    }
    expect(mail.sent).toHaveLength(1);
  });

  it('takes over a run that a restart interrupted (TC-13.6)', async () => {
    const mail = capturingSender();
    // The 12:30 tick in Manila, after the 12:00 run was cut off.
    const day = new Date('2026-11-25T04:30:00.000Z');
    await start({ now: day, mail });
    await dueVehicle();
    await createUser(prisma, {
      role: 'ADMIN',
      email: `restart-${randomUUID().slice(0, 8)}@example.test`,
    });
    const key = {
      jobName: 'reminder-digest',
      runDate: new Date('2026-11-25T00:00:00Z'),
    };
    await prisma.jobRun.create({
      data: {
        ...key,
        startedAt: new Date('2026-11-25T04:00:00.000Z'),
        status: 'RUNNING',
        attempts: 1,
      },
    });
    await app.get(ReminderDigestJob).tick();
    expect(mail.sent).toHaveLength(1);
    await expect(
      prisma.jobRun.findUnique({ where: { jobName_runDate: key } }),
    ).resolves.toMatchObject({ status: 'SENT', attempts: 2 });
  });

  it('sends one digest even when triggered twice at once (TC-JOB-01)', async () => {
    const mail = capturingSender();
    const day = new Date('2026-11-28T04:00:00.000Z');
    await start({ now: day, mail });
    await dueVehicle();
    await createUser(prisma, {
      role: 'ADMIN',
      email: `twice-${randomUUID().slice(0, 8)}@example.test`,
    });
    const job = app.get(ReminderDigestJob);
    const results = await Promise.all([job.run(day), job.run(day)]);
    expect(results.sort()).toEqual(['SENT', 'SKIPPED']);
    expect(mail.sent).toHaveLength(1);
  });
});

// Mailpit runs in CI and in docker-compose.test.yml; MAILPIT_URL points at its web API.
describe.runIf(process.env.MAILPIT_URL)('digest through SMTP', () => {
  it('lands in Mailpit (TC-13.2)', async () => {
    const mailpit = process.env.MAILPIT_URL ?? '';
    const sender = new SmtpMailSender({
      host: process.env.MAILPIT_SMTP_HOST ?? '127.0.0.1',
      port: Number(process.env.MAILPIT_SMTP_PORT ?? 1025),
      secure: false,
      from: 'Ignition <reminders@example.test>',
    });
    const day = new Date('2026-11-27T04:00:00.000Z');
    await start({ now: day, mail: sender });
    const vehicle = await dueVehicle();
    const address = `mailpit-${randomUUID().slice(0, 8)}@example.test`;
    await createUser(prisma, { role: 'FLEET_OFFICER', email: address });
    await expect(app.get(ReminderDigestJob).run(day)).resolves.toBe('SENT');
    const search = await fetch(
      `${mailpit}/api/v1/search?query=${encodeURIComponent('to:' + address)}`,
    );
    const found = (await search.json()) as {
      messages: { ID: string; Subject: string }[];
    };
    expect(found.messages).toHaveLength(1);
    expect(found.messages[0].Subject).toMatch(
      /^Ignition: \d+ items? needs? renewal$/,
    );
    const body = await fetch(
      `${mailpit}/api/v1/message/${found.messages[0].ID}`,
    );
    expect(((await body.json()) as { Text: string }).Text).toContain(
      vehicle.plateNumber,
    );
  });
});
