# Create and Edit Input Validation Closure Plan

> **For agentic workers:** Use the superpowers:executing-plans skill to implement this plan task by task. Steps use checkboxes for tracking.

**Goal** Close every open item in the December 20 validation status with current, reproducible evidence and resolve the two decisions that can block full closure.

**Architecture** Extend the existing API, rendered-form, Outbox, and browser suites at their normal entry points. Make production changes where a regression exposes a defect and add the deferred pagination guard as its own change. Record the search decision and source-audit reconciliation in the status document.

**Tech stack** Node 24, pnpm, Next.js, React Hook Form, Zod, NestJS, Prisma, PostgreSQL, Vitest, Supertest, and Playwright.

**Spec** [December 20 status and item numbers](2026-12-20-create-edit-input-validation-status.md) and [original implementation plan](2026-12-20-create-edit-input-validation.md).

## Decisions approved December 21

- Keep the existing Job Order API search behavior and the existing UI limit.
- Keep the existing Spare Part, Vendor, and Mechanic search behavior.
- Use the December 20 implementation plan and status as the closure baseline. The standalone audit was unavailable for reconciliation.
- Execute the closure plan on the validation task branch.

## Constraints

- Start from the current `fix/create-edit-input-validation` branch. The status reviewed implementation commit `9077a64`. Existing passing evidence informs the work, and the final runs verify the closure revision.
- Preserve partial PATCH semantics, legacy edits, attachments, warning confirmations, and the API error envelope. Assert the returned field name and verify rejected writes leave records and related side effects unchanged.
- Use the injected server clock and Asia/Manila for date rules. Keep the supported calendar years 0001–9999, the seven-day capture window, and the five-minute allowance. Give the browser and server independent clocks in skew tests.
- Exercise API cases via `pnpm run test:e2e` on the dedicated database. Use Node 24 with native SWC and `docker compose -f docker-compose.test.yml up -d --wait` with the existing test environment variables. Use an isolated seeded API and production build for browser runs following `.github/workflows/playwright.yml`. Reuse role sessions and keep within the sign-in budget in `docs/test-plan.md`.
- For each task, add or extend the named scenarios and run its targeted command. A regression for existing behavior can pass on the first run. If a test exposes a defect, retain the failing result, make the smallest production fix, and rerun the task. Commit each passing task independently when executing the plan.

## Review focus

- Name normalization can expand the key even though the entered name fits. Check field focus and draft retention in Task 1.
- Manila midnight can make a date valid while its form stays open. Check both picker and submission in Task 2.
- A repeated Manila wall time can look unchanged while its UTC instant changes. Check the PATCH and reopened value in Task 3.
- A lost response after a committed write can leave a dependent End Trip waiting. Check the server record and linkage in Task 6.
- A stale linked-part price can make a valid order look too expensive, or the reverse. Verify the server's current price in Task 7.

## File map

| Tasks | Primary files |
|---|---|
| 1–3 | `backend/test/` feature API suites, and matching tests in `frontend/src/features/{vehicles,drivers,maintenance-directory,lookups,fuel,car-washes,trips}` |
| 4–6 | `frontend/src/features/{trips,car-washes,outbox}` form, sender, and queue tests, `backend/test/{checklists,car-washes}.e2e-spec.ts`, and `frontend/e2e/driver-offline.spec.ts` |
| 7–8 | `frontend/src/features/{job-orders,compliance,assignments,fuel,users,vehicles,drivers,maintenance-directory}` form and dialog tests, and the job-order API suite |
| 9 | `backend/src/common/` pagination helper, affected list services and their API suites, and API contracts if the chosen policy changes them |
| 10–11 | `frontend/e2e/` existing journeys, `docs/test-plan.md`, the December 20 status and original implementation plan |

## Task 1 — Imported identities and lookup ordering (7, 11, 14, 15, 19)

- [ ] In `vehicle-form.test.tsx` and `driver-form.test.tsx`, add “saves unrelated edits to an imported identity.” Seed values that fail the new ASCII rule, edit a different field, and assert the successful PATCH omits `plateNumber` or `licenseNumber`. Attempt a new invalid identity, assert its inline error and no PATCH, then correct it and assert the submitted value. In `directory-list.test.tsx`, submit a vendor name of 150 dotted capital I characters that expands when lowercased. Return the API's normalized `name` validation error, then assert focus, the visible field message, and retention of Name and Address.
- [ ] In `backend/test/lookups.e2e-spec.ts`, add a parameterized overflow race for automatic vs automatic POST, automatic vs explicit-rank POST, and automatic vs explicit-rank PATCH. Seed inactive and active rows tied at `2_147_483_647`, run each ordering sequentially against fresh fixtures to establish the allowed outcomes, then issue overlapping writes in the race. Use a controlled barrier around ordering-lock acquisition or release and assert the final ranks, successful writes, and per-operation audit data match a valid serial outcome. Assert an unrelated type stays unchanged. Extend the tied-rank fixture to assert list results for `sortOrder:desc`: ties use ascending name and ID before compaction, and compacted unique ranks reverse the prior ascending tie order.
- [ ] In `lookups-page.test.tsx`, add “reloads after a rejected reorder” for keyboard drag and Sort A–Z. Return the stale-snapshot response, change the follow-up GET fixture order, and assert one reorder request, a retry message, and displayed server order. Add HTTP 413 coverage and exercise the client preflight with an oversized encoded snapshot. Assert the 1 MB message, reload, and server order in both cases, plus zero reorder requests for preflight.
- [ ] Run `pnpm --dir backend run test:e2e lookups.e2e-spec.ts` and `pnpm --dir frontend exec vitest run src/features/vehicles src/features/drivers src/features/maintenance-directory src/features/lookups`. Expect all named cases to pass.

## Task 2 — Calendar-day boundaries and legacy date edits (22, 26, 27)

- [ ] In the API suites below, extend existing valid fixtures into a field-by-field year-zero table. Set one field at a time to `0000-01-01`, assert the field detail and unchanged state, then exercise `0001-01-01` and `9999-12-31` where allowed. For manual future ceilings and chronology, assert the relevant business-rule error when a supported date is disallowed. Use a valid companion date for each field.

  | API test files under `backend/test/` | Fields and writes |
  |---|---|
  | `fuel.e2e-spec.ts`, `car-washes.e2e-spec.ts`, `drivers.e2e-spec.ts` | `purchaseDate`, `washDate`, and `birthdate` on create and PATCH |
  | `job-order-lifecycle.e2e-spec.ts`, `job-orders.e2e-spec.ts` | `dateStarted` and `dateCompleted` on their respective actions and individually on PATCH |
  | `compliance.e2e-spec.ts` | `startDate` and `endDate` individually on create, PATCH, and Company Vehicle initial periods |

- [ ] In `fuel-form.test.tsx` and `driver-form.test.tsx`, add “saves a legacy date edit in three steps.” Seed a future fuel date or an invalid birthdate. Save an unrelated edit and assert the date key is absent, reopen and change to a different disallowed date and assert the field error and retained draft, then enter an allowed date and assert the exact PATCH. Assert unchanged attachment identifiers where present.
- [ ] In those tests and `car-wash-form.test.tsx`, add “updates an open picker after Manila midnight.” Open before `2026-11-30T16:00:00Z`, keep the picker and draft mounted, and advance across that instant. Before the boundary assert that December 1 is unavailable for fuel and wash, and November 30 is unavailable for birthdate. After the boundary assert the date can be selected and submitted while the draft and photo remain intact. Use Vitest clock controls and restore them after each test.
- [ ] Run `pnpm --dir backend run test:e2e fuel.e2e-spec.ts car-washes.e2e-spec.ts drivers.e2e-spec.ts job-order-lifecycle.e2e-spec.ts job-orders.e2e-spec.ts compliance.e2e-spec.ts` and `pnpm --dir frontend exec vitest run src/features/fuel src/features/car-washes src/features/drivers`. Expect every field and midnight case to pass.

## Task 3 — Trip correction, Manila timestamp round trips, and online End Trip retry (22, 31–34, 38)

- [ ] In `trip-form.test.tsx`, add “edits a legacy trip without moving its start.” Preserve a historical timestamp including milliseconds and its attachment through an unrelated PATCH with `startedAt` omitted. On reopen, try a changed future start and a start after stored completion on fixtures that isolate each rule. Assert the date field error and no invalid PATCH. Save a valid correction and reopen it. Add a rendered case for February 31 and the skipped `1977-03-28T00:00` wall time. Assert the date field error and no conversion into a submitted date.
- [ ] In `trip-form.test.tsx`, add “reopens the selected Manila occurrence.” Round-trip a modern value and `1944-01-01T09:00` (UTC `1944-01-01T00:00:00.000Z`). Select UTC+09:00 for `1977-09-21T23:00`, persist `1977-09-21T14:00:00.000Z`, and reopen. Change only the offset to UTC+08:00, assert PATCH sends `1977-09-21T15:00:00.000Z`, then reopen and assert the same wall time with the second offset selected. In `checklists.e2e-spec.ts`, assert both instants can be stored and returned with valid chronology. Cover year zero and a wall time whose conversion would serialize outside the supported UTC years.
- [ ] In `end-trip-form.test.tsx`, add “retries on the same form at the stored start.” Reject the first completion when server time is earlier, assert the recorded Manila start message and the original reading and photo, then retry at equality. Assert successful completion with the original draft and the saved API result shown.
- [ ] Run `pnpm --dir backend run test:e2e checklists.e2e-spec.ts` and `pnpm --dir frontend exec vitest run src/features/trips src/features/checklists src/lib/formatters.test.ts`. Expect trip storage, reopen, chronology, and retry cases to pass.

## Task 4 — Queued capture preservation and retry (39–41, 43)

- [ ] In `end-trip-form.test.tsx`, edit an existing queued end with the clock advanced. Assert read-only capture display and queue replacement retains the original `capturedAt`, key, and photo or upload reference. For an originally early capture, assert changing the reading cannot move the capture into the valid window and that the office recovery path remains available.
- [ ] In `car-wash-form.test.tsx` and `driver-offline.spec.ts`, edit a queued wash captured at 00:02 Manila with the server at 23:58 the prior day. Assert the capture day is read-only, the original key and capture survive editing, and a real replay sends the required `washDate` and saves the capture-derived next day with the expected photo.
- [ ] In `end-trip-form.test.tsx` and `driver-offline.spec.ts`, exercise an uncertain online End Trip with a device reading earlier than the stored start and server time already at or beyond it. Use the original attempted key, capture and upload in two cases: drop the request before server receipt and drop the response after a real commit. Assert fallback queues both. In the first case replay classifies the original early capture into office recovery with no completion. In the second it returns the stored success and updates the UI with exactly one completion.
- [ ] In `outbox-page.test.tsx`, `send-outbox.test.ts`, and `driver-offline.spec.ts`, exercise the real Retry control with a future capture. Retry while still beyond the five-minute allowance and observe Needs attention again. Advance within the allowance, retry, and verify one saved record, unchanged body, capture, key and upload ID, and zero replacement uploads. Verify unrelated entries can progress and dependent ends wait for their start. Reuse coverage for the expired and before-start office paths and add assertions if either classification is missing.
- [ ] Run `pnpm --dir frontend exec vitest run src/features/trips src/features/car-washes src/features/outbox`. Run the Pixel 7 browser command in Task 10 for the real API replay cases.

## Task 5 — Ambiguous uploads and cross-tab draft ownership (44, 45, 48)

- [ ] In `driver-offline.spec.ts` and the relevant backend checklist/wash API tests, separate a removed orphan upload from an upload already attached to a saved record. Create both with real API fixtures. Use the real cleanup path or its database fixture equivalent for the removed row. Replay with the stored upload ID and verify `FILE_CATEGORY_MISMATCH`, Needs attention with office guidance, retained local photo and payload, and no replacement upload or additional record. Verify the already-attached file remains on its original record.
- [ ] In `outbox-page.test.tsx` and the Start Trip, End Trip, and car wash form and browser tests, exercise the normal Outbox action and each direct queued-editor URL emitted by `outbox-page.tsx`. Assert visible draft and office guidance, no submit or photo replacement, and unchanged capture, upload reference, revision, and key after attempted interaction. Confirm queue replacement itself rejects the ambiguous entry.
- [ ] In `driver-offline.spec.ts`, use two pages in one signed-in browser context. Parameterize the editor type across Start Trip, End Trip and wash, and the second-tab transition across Retry, Discard and settlement. Hold the sender when needed to observe the Retry transition distinctly. Verify the first tab keeps its typed values and photo mounted, explains the conflict and disables Save. Check that a discarded or settled entry stays absent and that retry takes no second key. Use form/queue tests for the ownership change guard so switching accounts cannot write the previous driver's draft.
- [ ] Run `pnpm --dir backend run test:e2e checklists.e2e-spec.ts car-washes.e2e-spec.ts files.e2e-spec.ts` and `pnpm --dir frontend exec vitest run src/features/trips src/features/car-washes src/features/outbox`. Run Task 10's Pixel 7 command for both upload cases and cross-tab coverage.

## Task 6 — Sender races, dependent End Trip linkage, and app reopen (47, 49–51)

- [ ] In `send-outbox.test.ts` and `end-trip-form.test.tsx`, add “settlement honors the current dependent end.” Hold a Start Trip save after the sender snapshot. Exercise late End Trip enqueue, discarding a dependent end before start settlement, and saving an already-open end form just after settlement. Assert the persisted server checklist ID on any end replay and absence of the discarded row. For a discarded start, assert the open end form keeps the reading and photo, shows the recovery message, and adds no entry.
- [ ] In `outbox-sender.test.tsx`, `outbox-page.test.tsx`, `unsent-entries-dialog.test.tsx`, and the driver form tests, hold an earlier record POST in `SUBMITTING`. Assert it counts on the home and sign-out surfaces, Discard is unavailable, and an overlapping unrelated form save queues behind it. Exercise network loss then reconnect and auth rejection then sign-in. Assert the older request resumes with the same key and the later submission proceeds in order. Include a live sender in another tab to prove reopening does not start a second send.
- [ ] In `driver-offline.spec.ts`, close the app page while a Start Trip submission is in flight, then reopen in the same persistent browser state. Hold the original request in one case before it reaches the API and in another after the API stores the idempotency response but before the client receives it. Use test-controlled network barriers that work with the built service worker, and verify which side of the server commit each case reached. Assert the replay's body, capture, upload ID and key match the original request, exactly one start is saved in each case, the entry settles once, and its dependent End Trip completes that same server checklist. Run both cases within the API's existing idempotency window.
- [ ] Run `pnpm --dir frontend exec vitest run src/features/outbox src/features/trips src/features/car-washes` and Task 10's Pixel 7 browser command. Expect the races and both restart cases to pass.

## Task 7 — Job order dates and material costs (58, 67, 68)

- [ ] In `job-order-form.test.tsx`, add “changes a legacy order without resaving its dates.” Use an editable order with an invalid legacy date, assert an unrelated PATCH omits both date keys, then assert rejection of a changed future date and a chronology-invalid combination keeps the draft. Save a valid date correction and assert only changed fields are sent. In `job-order-actions.test.tsx`, feed field-level API errors for Start and Complete, including detail and row-menu actions. Assert `dateStarted` or `dateCompleted` receives the error and focus, and a corrected resubmission keeps the other draft values.
- [ ] In `totals.test.ts`, test `pricedMaterials()` with two saved snapshots of one linked part at distinct prices in stored order and a third line for that part. Assert the first two use their saved prices, the third uses the current part price, and a line without either uses the entered price. Assert the preview and API agree on matching and centavo rounding. For `orderCostIssue()`, test `9999999999999999.99` and one cent above separately at line, subtotal and order level. For subtotal overflow, add a one-cent line to a maximum-priced line of quantity 1. For order overflow, add one cent of other cost to the maximum subtotal. For line overflow, use quantity 2 and unit price `5000000000000000.00`.
- [ ] In `job-order-form.test.tsx` and `backend/test/job-orders.e2e-spec.ts`, exercise the stale linked-price cases with a new line. Test a preview overflow when the price drops before save and an accepted preview when the price rises before save. Require success with server-calculated totals in the first case. In the second require an API `materials` error, focus on the accessible section, an unchanged stored order or no new order, and a retained editable draft.
- [ ] Run `pnpm --dir frontend exec vitest run src/features/job-orders` and `pnpm --dir backend run test:e2e job-orders.e2e-spec.ts job-order-lifecycle.e2e-spec.ts`. Expect draft, cost precedence, exact-limit, and server-price cases to pass.

## Task 8 — Dialog text limits, picker selections, and compliance history (62, 70, 74, 75, 77)

- [ ] In `period-dialog.test.tsx` and `compliance-tab.test.tsx`, enter a valid period beginning `1800-05-17`, assert the outgoing day, display `17 May 1800` from the saved response, then reopen the actual editor and assert the date input still holds `1800-05-17`. Add “renews from the preceding active period immediately after void” in `compliance-tab.test.tsx` and `compliance-board.test.tsx`. Hold the refreshed latest-active lookup and verify the old cached period cannot initialize the draft. Resolve it with the preceding active period and assert the derived dates and refreshed history.
- [ ] Extend the existing form/dialog tests using every field and limit in the original plan's text-limit table. Cover Vehicle and initial Registration/Insurance, Driver, User, Job Order and material lines, Vendor, Mechanic, and Compliance Period. For each field assert visible limit guidance, a whitespace-padded value whose trimmed text is exactly the limit saves, one meaningful character over shows the field error, and the rest of the draft survives. Exercise keyboard focus for each dialog and for errors in hidden tabs or sections. Keep the assignment note input cap in Task 10.
- [ ] Extend `user-form.test.tsx`, `assign-dialog.test.tsx`, `fuel-form.test.tsx`, and `job-order-form.test.tsx` for each picker in the table. In every applicable picker submit an eligible page-two value, then clear or change the search so the selected ID is absent from current results. Assert its label still displays and its ID still submits. Test an existing off-page selection on edit where the form supports it.

  | Form | Pickers and eligibility |
  |---|---|
  | User | Active unlinked driver, with linked drivers on page one |
  | Assign | Eligible driver and company vehicle |
  | Fuel | Driver and company/personal vehicle in their applicable modes |
  | Job Order | Driver and company vehicle |

- [ ] In the Fuel and Job Order suites, choose a page-two vehicle assigned to a driver missing from the driver results. Verify autofill displays and sends that ID. Select a different driver manually, switch vehicles, and verify the manually selected driver's label and ID remain.
- [ ] Run `pnpm --dir frontend exec vitest run src/features/vehicles src/features/drivers src/features/users src/features/job-orders src/features/maintenance-directory src/features/compliance src/features/assignments src/features/fuel`. Expect the full text and picker matrices and compliance reopen cases to pass.

## Task 9 — Page-offset follow-up and search policy (78)

- [ ] Take the deferred offset change as a separate reviewable commit. Inventory request-derived page offsets with `rg -n 'skip:.*page|pageSize.*page' backend/src`. Cover assignments, audit including entity history, car washes, checklists, compliance, drivers, fuel, job orders, lookups, mechanics, parts, stock movements, users, and both paginated vehicle lists. Identify any route that already returns an empty page and preserve its status and metadata. Leave internal export loops out of this request-pagination change.
- [ ] Add representative API cases in `backend/test/job-orders.e2e-spec.ts`, `lookups.e2e-spec.ts`, and `vehicles.e2e-spec.ts` for ordinary first/second pages, a far-out page, a page whose offset exceeds `2_147_483_647`, and `page=9007199254740991&pageSize=100`. Assert accepted huge pages return HTTP 200, empty items, original page/pageSize, and the correct filtered totals. Assert an out-of-schema page still returns its existing error. Cover all changed list services in the final API run.
- [ ] Proposed implementation for the offset follow-up: add `pageOffset(page: number, pageSize: number): number | null` to `backend/src/common/pagination.ts` with a signed 32-bit maximum offset of `2_147_483_647`. Compare `page - 1` to `Math.floor(2_147_483_647 / pageSize)` before multiplying. Test the exact threshold and first value over it in `backend/src/common/pagination.spec.ts`, plus ordinary pages and the maximum accepted page size. When the helper returns `null`, skip the item query and retain the filtered count and pagination response. Preserve the existing count, order, filters, and page schema for normal requests.
- [x] Record the search-policy decision. Keep current Job Order, Spare Part, Vendor, and Mechanic search behavior. Item 78 still requires passing offset coverage.
- [ ] Run `pnpm --dir backend run test src/common/pagination.spec.ts` and `pnpm --dir backend run test:e2e job-orders.e2e-spec.ts lookups.e2e-spec.ts vehicles.e2e-spec.ts spare-parts.e2e-spec.ts vendors-mechanics.e2e-spec.ts`. Expect offset coverage and any approved search contract tests to pass.

## Task 10 — Browser acceptance and final runs (79, 80; evidence for 81)

- [ ] Extend `assignments.spec.ts` for Assign and Release. Verify the visible 500-character limit and paste cap, successful 500-character saves, and inline focus plus draft retention on injected Note field errors. Reuse the API regression for 501-character rejection.
- [ ] Extend `fuel-entry.spec.ts` and `job-orders.spec.ts` for an exact maximum that saves, an invalid typed or pasted draft whose field or section receives focus, and a successful correction. Preserve unusual-reading and distance confirmation flows and verify submitted confirmation data. Add desktop legacy correction journeys for fuel, drivers, office car washes, trips, and editable job orders. Place driver and office trip/wash cases in a focused `frontend/e2e/legacy-validation.spec.ts` and register it among the seeded desktop specs in `frontend/playwright.config.ts`. Seed invalid historical values through the isolated fixture database where the current API rejects them. In each journey assert unrelated edit first with the legacy field omitted, a successful date repair afterward, and unchanged attachments and unrelated values on both saves. Include keyboard focus and first invalid tab/section visibility in the applicable dialogs.
- [ ] Extend `driver-trip.spec.ts` and `driver-car-wash.spec.ts` to verify required-field focus, draft correction and successful mobile saves. Run the offline desktop-independent journeys from Tasks 4–6 on Pixel 7 with a built app. Include editable and read-only Outbox cases, real Retry from Needs attention, and count, replay, and attachment assertions.
- [ ] Run `pnpm check --concurrency=1` and `pnpm --dir backend run test:e2e --maxWorkers=1` from the root with the dedicated API database. Record current test counts and failures or skips. The earlier 854 unit/component, 286 affected API, 18 compliance and 10 browser results are the baseline.
- [ ] With `PLAYWRIGHT_SUITE=standard`, `PLAYWRIGHT_BASE_URL` and seed credentials set, run `pnpm --dir frontend exec playwright test assignments.spec.ts fuel-entry.spec.ts job-orders.spec.ts job-order-lifecycle.spec.ts compliance-renewal.spec.ts legacy-validation.spec.ts --project=desktop-chromium --workers=1` and `pnpm --dir frontend exec playwright test driver-trip.spec.ts driver-car-wash.spec.ts driver-offline.spec.ts --project=pixel-7 --workers=1`. Run the online driver trip/wash journeys with the same command on `--project=iphone-14`. Check collection with `--list` before running. The existing service-worker offline journey targets Chromium. Count each required case only when it runs and passes. Record the profile, command, counts, and evidence location.

## Task 11 — Source audit and closeout (81 and all open items)

- [x] Resolve the closure baseline. The standalone December 20 input-validation audit was unavailable. The user approved the December 20 implementation plan and status as the baseline.
- [ ] For a recovered audit, map each finding to its original item and the implementation commit, passing test, or explicit disposition. Add a focused task for any finding still uncovered before closing it. With an approved substitute baseline, map every original plan item against current evidence, preserve the provenance gap, and identify the recorded decision that resolves it.
- [ ] Update `docs/test-plan.md` with the new acceptance coverage. Update OpenAPI and the readable API spec for any changed contract. Reconcile both December 20 documents against the closure evidence. For every formerly open item record the test name, path, and run or the explicit scope decision. Keep any pending decision, missing evidence, or failed case open and give its specific blocker.
- [ ] Check the final revision and evidence together. Require passing targeted regressions, repository/API/browser runs, the recorded search decision, and either source-audit reconciliation or the approved substitute before declaring all 81 items closed.

## Open-item coverage

| Task | December 20 status items |
|---|---|
| 1 | 7, 11, 14, 15, 19 |
| 2 | 22, 26, 27 |
| 3 | 22, 31, 32, 33, 34, 38 |
| 4 | 39, 40, 41, 43 |
| 5 | 44, 45, 48 |
| 6 | 47, 49, 50, 51 |
| 7 | 58, 67, 68 |
| 8 | 62, 70, 74, 75, 77 |
| 9 | 78 |
| 10 | 79, 80, 81 |
| 11 | 81 |
