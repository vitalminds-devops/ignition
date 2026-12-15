import { createTransport } from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface MailMessage {
  to: string[];
  subject: string;
  html: string;
  text: string;
}

/** The one seam to the email provider (ADR-0005). */
export interface MailSender {
  send(message: MailMessage): Promise<void>;
}

export const MAIL_SENDER = Symbol('MAIL_SENDER');

export class MailNotConfiguredError extends Error {
  constructor() {
    super('Email is not configured (MAIL_TRANSPORT is unset).');
    this.name = 'MailNotConfiguredError';
  }
}

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
  redirectTo?: string;
}

const CONNECTION_TIMEOUT_MS = 10_000;
const SEND_TIMEOUT_MS = 30_000;

export class SmtpMailSender implements MailSender {
  private readonly transport: Transporter;

  constructor(private readonly settings: SmtpSettings) {
    this.transport = createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: settings.user
        ? { user: settings.user, pass: settings.password }
        : undefined,
      connectionTimeout: CONNECTION_TIMEOUT_MS,
      socketTimeout: SEND_TIMEOUT_MS,
    });
  }

  async send({ to, subject, html, text }: MailMessage): Promise<void> {
    // Dev and staging send everything to one inbox (MAIL_REDIRECT_TO).
    const recipients = this.settings.redirectTo
      ? [this.settings.redirectTo]
      : to;
    await this.transport.sendMail({
      from: this.settings.from,
      to: recipients,
      subject,
      html,
      text,
    });
  }
}

export class DisabledMailSender implements MailSender {
  send(): Promise<void> {
    return Promise.reject(new MailNotConfiguredError());
  }
}
