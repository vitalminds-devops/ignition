import { Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AuthModule } from '#src/auth/auth.module.js';
import { HeaderCountsRegistry } from '#src/auth/header-counts.registry.js';
import { CLOCK } from '#src/common/clock.js';
import { ComplianceModule } from '#src/compliance/compliance.module.js';
import { ComplianceService } from '#src/compliance/compliance.service.js';
import { JobsModule } from '#src/jobs/jobs.module.js';
import { MailModule } from '#src/mail/mail.module.js';
import { PrismaModule } from '#src/prisma/prisma.module.js';
import { SettingsModule } from '#src/settings/settings.module.js';
import {
  DEFAULT_RETRY_DELAYS_MS,
  DIGEST_RETRY_DELAYS,
  ReminderDigestJob,
} from './reminder-digest.job.js';
import { RemindersController } from './reminders.controller.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ComplianceModule,
    JobsModule,
    MailModule,
    SettingsModule,
  ],
  controllers: [RemindersController],
  providers: [
    ReminderDigestJob,
    { provide: CLOCK, useValue: () => new Date() },
    { provide: DIGEST_RETRY_DELAYS, useValue: DEFAULT_RETRY_DELAYS_MS },
  ],
  exports: [ReminderDigestJob],
})
export class RemindersModule implements OnModuleInit {
  constructor(
    private readonly headerCounts: HeaderCountsRegistry,
    private readonly compliance: ComplianceService,
  ) {}

  onModuleInit(): void {
    // shortcut: recomputed on every /auth/me; fine for a fleet of hundreds, cache per minute if it grows.
    this.headerCounts.registerExpiringItems(
      async () => (await this.compliance.dueItems()).length,
    );
  }
}
