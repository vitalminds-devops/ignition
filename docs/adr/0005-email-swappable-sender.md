# 0005. Email: nodemailer over SMTP behind a swappable MailSender interface

- **Status:** Accepted
- **Date:** 2026-11-24

## Context
The daily expiry digest (PRD F4) is the only email. The dev wants nodemailer now and an easy way to switch to an email service later, such as one with an HTTP API. The approved list names `nodemailer` over SMTP with MJML templates, and Mailpit in development.

## Decision
- The `mail` module defines a `MailSender` interface with one method, `send(message)`, where the message has recipients, subject, HTML, and text.
- `SmtpMailSender` implements it with nodemailer, configured from the `SMTP_*` env vars. It's registered under the injection token `MAIL_SENDER` and selected by `MAIL_TRANSPORT=smtp`.
- Templates are MJML, rendered to HTML and text by a `MailTemplates` service that's separate from the transport.
- `MAIL_REDIRECT_TO` sends every email to one address on dev and staging. Local development uses Mailpit.
- Emails are sent after the database commit. The caller (the reminder job) handles retries.

## Consequences
- Switching providers takes one of two forms:
  - Any SMTP provider (Brevo, Google Workspace, SES SMTP) is a config change only.
  - An HTTP API provider is one new class implementing `MailSender` plus a new `MAIL_TRANSPORT` value.
  In both cases callers and templates don't change.
- One small interface to maintain.

## Alternatives considered
- **Calling nodemailer directly from the reminder service:** less code today, but switching providers would touch callers.
- **A provider SDK now:** ties the code to one vendor before one is chosen.
