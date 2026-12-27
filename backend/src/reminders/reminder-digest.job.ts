import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PinoLogger } from 'nestjs-pino';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { appConfig } from '#src/config/app-config.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { JOB_TIME_ZONE, JobRunsService } from '#src/jobs/job-runs.service.js';
import { MAIL_SENDER } from '#src/mail/mail-sender.js';
import type { MailMessage, MailSender } from '#src/mail/mail-sender.js';
import { MailTemplates } from '#src/mail/mail-templates.js';
import { LAST_SEND_TIME } from '#src/settings/settings.schemas.js';
import { SettingsService } from '#src/settings/settings.service.js';
import { buildDigest } from './reminder-digest.js';
import { ReminderItemsService } from './reminder-items.service.js';

export const DIGEST_JOB = 'reminder-digest';
/** Waits between the 3 SMTP attempts inside one run (tech design §6). */
export const DIGEST_RETRY_DELAYS = Symbol('DIGEST_RETRY_DELAYS');
export const DEFAULT_RETRY_DELAYS_MS = [60_000, 300_000];

const manilaTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: JOB_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** True from the configured send time until 18:00, Asia/Manila (ADR-0006). */
export function isInSendWindow(now: Date, sendTime: string): boolean {
  const time = manilaTime.format(now);
  return time >= sendTime && time <= LAST_SEND_TIME;
}

@Injectable()
export class ReminderDigestJob {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(MAIL_SENDER) private readonly mail: MailSender,
    @Inject(DIGEST_RETRY_DELAYS) private readonly retryDelays: number[],
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
    private readonly runs: JobRunsService,
    private readonly reminders: ReminderItemsService,
    private readonly settings: SettingsService,
    private readonly templates: MailTemplates,
    private readonly logger: PinoLogger,
  ) {}

  @Cron('0 0,30 * * * *', { name: DIGEST_JOB, timeZone: JOB_TIME_ZONE })
  async tick(): Promise<void> {
    const now = this.clock();
    const { reminderSendTime } = await this.settings.values();
    if (isInSendWindow(now, reminderSendTime)) await this.run(now);
  }

  /** One digest per Manila day; a FAILED day retries on the next tick (TC-JOB-01). */
  run(now = this.clock()) {
    return this.runs.runOnce(DIGEST_JOB, () => this.send(), now);
  }

  private async send(): Promise<'SENT' | 'NOTHING_TO_SEND'> {
    const items = await this.reminders.list();
    if (!items.length) return 'NOTHING_TO_SEND';
    const recipients = await this.prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: ['ADMIN', 'FLEET_OFFICER'] },
        email: { not: null },
      },
      select: { email: true },
      orderBy: { email: 'asc' },
    });
    const to = recipients.flatMap(({ email }) => (email ? [email] : []));
    if (!to.length) {
      this.logger.warn({
        event: 'reminder.no_recipients',
        items: items.length,
      });
      return 'NOTHING_TO_SEND';
    }
    const rendered = await this.templates.renderDigest(
      buildDigest(items, this.config.origin),
    );
    await this.sendWithRetries({ to, ...rendered });
    this.logger.info({
      event: 'reminder.digest_sent',
      items: items.length,
      recipients: to.length,
      day: manilaDate(this.clock()),
    });
    return 'SENT';
  }

  private async sendWithRetries(message: MailMessage): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.mail.send(message);
        return;
      } catch (error) {
        // Error names only: SMTP errors can echo addresses (BR-13, logging rules).
        this.logger.warn({
          event: 'reminder.email_failed',
          attempt: attempt + 1,
          error: error instanceof Error ? error.name : 'Error',
        });
        const delay = this.retryDelays.at(attempt);
        if (delay === undefined) throw error;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
}
