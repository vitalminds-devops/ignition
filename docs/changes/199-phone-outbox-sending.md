# #199 Phone outbox and sending

- Tech design: §7 offline flow: a 400, 403, or 404 at send time also moves the entry to Needs attention; a 401, or a 403 `CSRF_TOKEN_INVALID` or `PASSWORD_CHANGE_REQUIRED`, pauses until sign-in; network errors, timeouts, 5xx, and 409 `IDEMPOTENCY_IN_PROGRESS` stop until the next trigger; uploaded photo ids are kept on the entry for retries
- Test plan: added AC-42.2, AC-42.4, AC-43.1, AC-43.3 coverage rows; AC-42.5 also covered by FE unit; added TC-42.2, TC-42.4, TC-42.5b, TC-43.1, TC-43.3, TC-BR-38
- Test plan: the "141 acceptance criteria, 141 covered" count is not updated here; recount at release
