import { Module } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '#src/config/app-config.js';
import {
  DisabledMailSender,
  MAIL_SENDER,
  SmtpMailSender,
} from './mail-sender.js';
import type { MailSender } from './mail-sender.js';
import { MailTemplates } from './mail-templates.js';

@Module({
  providers: [
    MailTemplates,
    {
      provide: MAIL_SENDER,
      inject: [appConfig.KEY],
      useFactory: ({ mail }: ConfigType<typeof appConfig>): MailSender =>
        mail.transport === 'smtp' && mail.host && mail.from
          ? new SmtpMailSender({ ...mail, host: mail.host, from: mail.from })
          : new DisabledMailSender(),
    },
  ],
  exports: [MAIL_SENDER, MailTemplates],
})
export class MailModule {}
