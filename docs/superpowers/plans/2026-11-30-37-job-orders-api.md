# Job Orders API Implementation Plan

Deliver #37 (T-3.5) under US-17, US-18, US-24, BR-18, BR-19, and the four Job Orders API operations. Use the JobOrder, JobOrderMaterial, JobOrderEvent, and DocumentCounter models, UI flows §4.10 and flow 5, and TC-17.1–TC-18.3, TC-24.1, TC-BR-19, and TC-NUM-01.

## Approval and staged dependencies

- [ ] Approve the plan and migration on isolated local PostgreSQL. Create the four planned tables and add the stock ledger's deferred job-order foreign key. Run `sync-docs` in plan mode before coding.
- [ ] `checklists` is absent and belongs to M4. Keep the nullable `sourceChecklistId` and its index, return 422 `INACTIVE_REFERENCE` for a non-null value, and add the FK and linking behavior when checklist-to-job-order creation ships. Start with Draft orders and advertise only actions available in this issue. Lifecycle operations and approval resets belong to #38. Receipts remain empty until #39.
- [ ] Preserve the allocated number if the request date changes. Use the request date's year at creation. Correct the create and edit API examples to show `ODOMETER_BELOW_LATEST`, consistent with the endpoint notes and PRD. Document standard 400 validation on the detail path.

## Tests first

- [ ] Add API tests for all four operations, including validation, 401, 403, 404 where applicable, existing role and approval access, and the specified behavior and filters. Cover 20 concurrent consecutive numbers, year rollovers and number immutability, no number consumed on failed creation, Company and Disposed guards, and warning/resubmit with no writes on the initial warning.
- [ ] Add pure Decimal tests and API tests for linked-part defaults, immutable historical price snapshots, line rounding, subtotal and total, inactive references, and rollback when a replacement fails. Test the initial event and transactional audit.
- [ ] Cover the #35 and #36 handoff. An issue can link to an open job order for the selected vehicle once the API exists. The ledger exposes its job-order number and the stock dialog shows eligible orders for the selected vehicle. Test missing, closed, and mismatched orders. Extend the existing Playwright journey for that picker.
- [ ] Run the focused tests and verify they fail before the implementation.

## Implementation and verification

- [ ] Add the Prisma models, relations, indexes, checks and SQL migration under `backend/prisma/`. Use a transactional per-year counter with `UPDATE … RETURNING`. Use existing vehicle, authorization, confirmation, audit, and pagination helpers.
- [ ] Add `backend/src/job-orders/`. Implement list/filter, create, get, and update. Serialize concurrent edits, replace material lines atomically, calculate from Decimal values, and preserve snapshots for existing same-order linked lines on later edits. Write the initial event with the order and expose only currently usable actions.
- [ ] Resolve and validate the stock ledger relation. In the spare parts movement dialog, restore the optional job-order picker once a Company vehicle is selected. The list is scoped to that vehicle and open orders. Preserve current non-linked stock movement behavior.
- [ ] Merge latest `development`, run typecheck, lint, unit tests, build, backend API tests, the affected Playwright journey, and `sync-docs` in check mode. Check the affected stock dialog in Edge and capture desktop and phone screenshots for the PR.
- [ ] Open a Conventional Commit PR with `Closes #37`. Squash-merge only after every CI check passes and GitHub reports CLEAN. Update local `development` and remove the task branch.

## Docs impact

Update data-model notes for the checklist dependency and completion of the stock ledger foreign key. Update the readable API spec and OpenAPI for the warning examples and documented interim behavior. Remove the stock picker deferral in UI flows and record the extended browser coverage and task change note.
