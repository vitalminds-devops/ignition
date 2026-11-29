# #24 Reminders API, mail module, and daily digest

- PRD: AC-03.1 adds an optional, unique user email; AC-13.2 sends the digest to active Admins and Fleet Officers with an email address.
- Data model: `users.email`.
- API spec and OpenAPI: `email` on Users endpoints (409 when taken); reminders scope note; `/settings` `lastReminderRun` filled in.
- Tech design: `reminders` and `mail` module locations; the digest starts at the settings send time.
- Config: mail env vars are optional (email off without `MAIL_TRANSPORT`; empty values count as unset); `.env.example` lists them plus the Mailpit test vars. CI's backend job and `docker-compose.test.yml` run Mailpit for the real-SMTP API test.
- Auth: `/auth/me` `counts.expiringItems` is filled for roles that may read reminders.
- Deploy: `docker-compose.yml` leaves `MAIL_TRANSPORT` empty by default, so a server without SMTP settings starts with email off (the digest run shows FAILED on Settings); set `MAIL_TRANSPORT=smtp`, `SMTP_HOST`, and `MAIL_FROM` to turn it on.
