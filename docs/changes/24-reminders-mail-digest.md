# #24 Reminders API, mail module, and daily digest

- PRD: AC-03.1 adds an optional, unique user email; AC-13.2 sends the digest to active Admins and Fleet Officers with an email address.
- Data model: `users.email`.
- API spec and OpenAPI: `email` on Users endpoints (409 when taken); reminders scope note; `/settings` `lastReminderRun` filled in.
- Tech design: `reminders` and `mail` module locations; the digest starts at the settings send time.
