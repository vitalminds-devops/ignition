import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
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
// shortcut: lastReminderRun is always null until the reminder job lands in T-1.9.
export type SettingsView = SettingsRecord & { lastReminderRun: null };

@Injectable()
export class SettingsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
  ) {}

  /** Pass the open transaction when calling from inside one. */
  async get(
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<SettingsView> {
    return toView(await this.read(client));
  }

  async update(
    input: UpdateSettingsInput,
  ): Promise<AuditedResult<SettingsView>> {
    const tx = this.audit.getTransaction();
    const before = await this.read(tx);
    const { id, ...after } = await tx.systemSettings.upsert({
      where: { singleton: true },
      create: { ...DEFAULT_SETTINGS, ...input },
      update: input,
      select: { id: true, ...settingsSelect },
    });
    return {
      value: toView(after),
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
    const record = await client.systemSettings.findUnique({
      where: { singleton: true },
      select: settingsSelect,
    });
    return record ?? DEFAULT_SETTINGS;
  }
}

function toView(record: SettingsRecord): SettingsView {
  return { ...record, lastReminderRun: null };
}
