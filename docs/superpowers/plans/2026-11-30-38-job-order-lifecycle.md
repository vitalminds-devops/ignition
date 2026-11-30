# Job Order Lifecycle and Approval API Implementation Plan

Deliver #38 (T-3.6) using US-19–US-21, BR-20–BR-23, the existing JobOrder and JobOrderEvent models, the lifecycle and history endpoints, UI flow 5, and TC-19.1–TC-21.7, TC-07.1, and TC-BR-21–TC-BR-23.

## Approval

- [ ] Approve the plan, including implementation of the existing `counts.awaitingMyApproval` field in the auth response. Keep the existing response shape and authorization rules. No migration or package change is planned.
- [ ] Approve correcting the lifecycle response examples that currently show Draft after submit, approve, or later transitions. Run `sync-docs` in plan mode after approval.

## Tests first

- [ ] Add a pure transition-table suite covering every action and starting status. Add API tests for each route's validation, authentication, authorization, not-found handling, and effects. Verify same-order races, self-approval copy, duplicate actions, permitted start and completion dates, and all required notes and reasons.
- [ ] Cover scope and cost reset warnings with unchanged state before confirmation, allowed non-scope edits that preserve approval, locked terminal states, event and audit history, approver queue and count parity, and vehicle status changes in both directions.
- [ ] Verify completion atomically issues all linked material lines, lists every short part, and rolls everything back on failure. Test duplicate material lines sharing one part and prove cancellation never issues stock.

## Implement and verify

- [ ] Add a pure transition table and audited lifecycle service under `backend/src/job-orders/`. Route actions through conditional updates that detect races and return 409. Update actor, dates, notes, and lifecycle events atomically. Expose the unpaginated event timeline and paginated audit history as specified by the API contract. Derive `allowedActions` from state and ability. Receipt actions wait for #39.
- [ ] Expand PATCH from Draft-only editing to the documented rules. Compare material and scope values before confirmation. On a confirmed reset clear approval fields, write the appropriate event, and update vehicle status. Keep Completed and Cancelled locked.
- [ ] Register job-order activity with vehicle status calculation. Approved, In progress, and On hold drive maintenance status. Before completion, lock linked parts in stable order, aggregate demand, check all balances, and write the status, stock ledger, and vehicle updates in one transaction.
- [ ] Populate the existing await-my-approval count in the auth response using the same rules as the Job Orders list. Keep the frontend action controls and receipt workflow in their assigned issues.
- [ ] Merge latest `development` before checks. Run typecheck, lint, unit tests, build, backend API tests, affected Playwright specs, and `sync-docs` in check mode. Open a Conventional Commit PR with `Closes #38` and verification results. Squash-merge only after all CI checks pass and GitHub reports CLEAN, then update `development` and remove the task branch.

## Docs impact

Remove the #38 lifecycle staging notes, correct examples, and record the count behavior and relevant tests in the task change note. Keep the existing schema and public route shapes.
