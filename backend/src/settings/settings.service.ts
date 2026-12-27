import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { JobRunsService } from '#src/jobs/job-runs.service.js';
import { LAST_SEND_TIME } from './settings.schemas.js';
import type { UpdateSettingsInput } from './settings.schemas.js';

// Matches the column defaults, for when the settings row hasn't been saved yet.
const DEFAULT_SETTINGS = { reminderWindowDays: 30, reminderSendTime: '07:00' };
const settingsSelect = {
  reminderWindowDays: true,
  reminderSendTime: true,
} as const satisfies Prisma.SystemSettingsSelect;

type SettingsRecord = Prisma.SystemSettingsGetPayload<{
  select: typeof settingsSelect;
}>;
/** Must match the digest job's name in `src/reminders`. */
const REMINDER_JOB = 'reminder-digest';
type LastRun = Awaited<ReturnType<JobRunsService['latest']>>;

/** Later times could be saved before AC-13.5, and the digest never sent for them. */
function limitSendTime<T extends SettingsRecord>(record: T): T {
  return record.reminderSendTime > LAST_SEND_TIME
    ? { ...record, reminderSendTime: LAST_SEND_TIME }
    : record;
}

export type SettingsView = SettingsRecord & { lastReminderRun: LastRun };

@Injectable()
export class SettingsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly jobRuns: JobRunsService,
  ) {}

  /** The page view, with the last reminder run (AC-13.4). */
  async get(): Promise<SettingsView> {
    const [record, lastReminderRun] = await Promise.all([
      this.read(this.prisma),
      this.jobRuns.latest(REMINDER_JOB),
    ]);
    return { ...record, lastReminderRun };
  }

  /** The values other modules need; pass the open transaction when calling from inside one. */
  values(
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<SettingsRecord> {
    return this.read(client);
  }

  async update(
    input: UpdateSettingsInput,
  ): Promise<AuditedResult<SettingsView>> {
    const tx = this.audit.getTransaction();
    const before = await this.read(tx);
    const { id, ...after } = limitSendTime(
      await tx.systemSettings.upsert({
        where: { singleton: true },
        create: { ...DEFAULT_SETTINGS, ...input },
        update: input,
        select: { id: true, ...settingsSelect },
      }),
    );
    return {
      value: {
        ...after,
        lastReminderRun: await this.jobRuns.latest(REMINDER_JOB),
      },
      audit: {
        entityType: 'SystemSettings',
        entityId: id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before,
        after,
      },
    };
  }

  private async read(
    client: Prisma.TransactionClient,
  ): Promise<SettingsRecord> {
    // Prisma batches findUnique calls using IN, which is unsupported for boolean keys.
    const record = await client.systemSettings.findFirst({
      where: { singleton: true },
      select: settingsSelect,
    });
    return record ? limitSendTime(record) : DEFAULT_SETTINGS;
  }
}
