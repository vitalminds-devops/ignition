# #254 Editable job order numbers: design

Approved by the dev on 2026-12-17. Task T-8.1; refs AC-17.1, AC-17.4 to AC-17.6, BR-19, BR-21, US-45.

## Intent
Paper job orders aren't always in sequence, so officers need to set the JO sequence on create and correct it later on any job order, with automatic numbering continuing after the highest number used and every change audited.

## Goals
- Optional sequence on create; blank keeps the automatic next number.
- **Change JO number** action on every status, Completed and Cancelled included.
- Counter raised to at least any hand-entered sequence (AC-17.6).
- Duplicate within the year refused with "This JO number is already in use."

## Non-goals
- No schema change or migration: `job_orders` already has `number_year`, `number_seq` and a unique `(number_year, number_seq)` index; the audit log carries the history.
- Changing the year directly. The year always comes from the date requested.
- Renumbering when the date requested changes (BR-19: it doesn't).

## Approaches
1. **Dedicated action endpoint (picked).** `POST /job-orders/{id}/number`, like submit and cancel. The regular edit stays locked on Completed and Cancelled; the lock logic is untouched.
2. Field on `PATCH`. Would need a per-field exception to the Completed/Cancelled lock and mixes renumbering into the edit form. Rejected.
3. Field named `number` (as the issue words it). Rejected: the field takes only the sequence, and the error detail should name the field the user typed in.

## Design
- **Create:** `createJobOrder` body gains optional `numberSeq` (integer 1 to 9999). Year = year of `dateRequested`. Without it, the existing counter `UPDATE … RETURNING` assigns the next number. With it, the counter row is upserted and raised with `GREATEST(last_value, numberSeq)` in the same transaction.
- **Change:** `POST /job-orders/{jobOrderId}/number` with `{ numberSeq }`. Permission `update` on `JobOrder` (Admin, Maintenance Officer); others get 403. Any status. Locks the job order row, recomputes `number`, `numberYear`, `numberSeq` from the current `dateRequested` year and the new sequence, raises that year's counter the same way, and changes nothing else (status, approval, events untouched). Audited as `job_order.number_changed` with the old and new number. Re-entering the current number succeeds as a no-op; the audit interceptor still records the call (with an empty diff), which is acceptable. The detail's `allowedActions` gains `changeNumber` for users who can edit, on every status including Completed and Cancelled, so the frontend shows the button only when the server allows it.
- **Duplicate:** Prisma `P2002` on the year/sequence index becomes 409 `CONFLICT` with detail `{ field: 'numberSeq', message: 'This JO number is already in use.' }`, following the existing P2002 translations (e.g. vendors, lookups). Nothing is saved.
- **Frontend:** optional **JO number** field on the New job order form (sequence only, with the `JO-{YYYY}-` prefix from the date requested); a **Change JO number** Dialog among the detail page actions for users who can edit; the 409 shown on the field. The T-7.10 job order action tutorials get a step for the Dialog.

## Left to the builder
- Exact counter SQL and where the shared "raise counter" helper sits in `job-orders.service.ts`.
- Dialog layout, following the existing action dialogs in `job-order-actions.tsx`.

## Docs impact
- API: `createJobOrder` gains `numberSeq`; add `changeJobOrderNumber` (`POST /job-orders/{jobOrderId}/number`) in `api-spec.md` and `openapi.yaml`.
- UI flows: New job order form field; Change JO number Dialog on the detail page.
- Test plan: update TC-17.1, TC-BR-19, TC-NUM-01; add cases for the change action.
- Change note: `docs/changes/254-editable-jo-numbers.md`.
