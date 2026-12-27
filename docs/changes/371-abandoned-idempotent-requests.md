# #371 Retry interrupted offline saves without duplicates

- PRD: added AC-42.7
- Tech design: idempotency keys store the response with the record and can be taken over after 2 minutes; the outbox holds only the entry that fails
- API spec: when `IDEMPOTENCY_IN_PROGRESS` ends
- UI flows: Outbox Send now message and Retry
- Test plan: added TC-42.7 and TC-42.7b
