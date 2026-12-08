# #198 Capture time and longer idempotency replay

- PRD: BR-39 allows 5 minutes of grace for phone clock drift in "not in the future"
- API spec: `POST /checklists`, `POST /checklists/{checklistId}/complete`, and `POST /car-washes` accept optional `capturedAt` (sets startedAt, completedAt, or the Manila washDate); new 422 `CAPTURED_AT_OUT_OF_RANGE`; `POST /checklists/{checklistId}/complete` accepts `Idempotency-Key`; idempotency replay window 24 hours → 8 days
- Test plan: added AC-42.3 and AC-42.5 coverage rows, TC-42.3, TC-42.5; TC-IDEM-01 covers end trip and the 8-day window
