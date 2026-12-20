# Create and Edit Input Validation Status

Reviewed all **81 checklist items** in the [implementation plan](2026-12-20-create-edit-input-validation.md) against commit `9077a64` and the recorded test runs. The four sections below preserve that review. The [December 21 closure evidence](#december-21-closure-evidence) updates the formerly open items. Together they form the approved substitute for the unavailable standalone audit.

## 1. Save boundaries

| # | Plan item | Status |
|---|---|---|
| 1 | Test 500- and 501-character assignment notes, a 20-character transfer plate, and transfer rollback | **Fixed** |
| 2 | Widen stored assignment history to 537 characters while keeping the 500-character input limit | **Fixed** |
| 3 | Show the note limit and field errors in Assign and Release, retain the draft, and check the browser cap | **Fixed** |
| 4 | Run the assignment API and component suites | **Fixed** |
| 5 | Test normalized plate, license, vendor, and lookup keys at and above their limits, including Unicode expansion and historical records | **Fixed** |
| 6 | Validate normalized keys before writes and preserve the stored key when the display value is unchanged | **Fixed** |
| 7 | Match plate and license rules in the forms and keep unrelated edits to imported records working | **Not fully fixed**. The rules are implemented. Dedicated frontend regressions for imported identities and normalized vendor-name errors are still open. |
| 8 | Flag oversized normalized plates and licenses in migration preflight | **Fixed** |
| 9 | Check generated company, category, and partner lookup names before rehearsal writes | **Fixed** |
| 10 | Run vehicle, driver, vendor/mechanic, lookup, and directory suites | **Fixed** |
| 11 | Test lookup overflow, inactive rows, tied ranks, rollback, and races with automatic and explicit ranks | **Not fully fixed**. Overflow, ties, and rollback are covered. The automatic-create versus automatic-create and explicit-rank POST/PATCH races remain open. |
| 12 | Lock lookup ordering writes by type and compact ranks before appending at the integer limit | **Fixed** |
| 13 | Compact ranks in one database update and check timestamps and rollback | **Fixed** |
| 14 | Verify tied rows in both ascending and descending order after compaction | **Not fully fixed**. Ascending order is covered. The descending tie-order regression remains open. |
| 15 | Save drag and Sort A–Z atomically, reject stale snapshots, and refresh on conflict | **Not fully fixed**. Both controls, the API race, and the endpoint docs are covered. The UI refresh after that conflict still needs a regression. |
| 16 | Record individual audit history for changed lookup ranks and keep bulk reorder atomic | **Fixed** |
| 17 | Reject a stale alphabetical sort after a rename that leaves ranks unchanged | **Fixed** |
| 18 | Require lookup management permission and reject duplicate or mixed-type IDs | **Fixed** |
| 19 | Keep bulk reorder within the 1 MB request limit and recover from an oversized request | **Not fully fixed**. The API rejection and absence of writes are tested. The UI message and reload still need a regression. |
| 20 | Include lookup type and changed-row count in the compaction audit event | **Fixed** |
| 21 | Run the lookup API suite | **Fixed** |

## 2. Dates, trip corrections, and Outbox recovery

| # | Plan item | Status |
|---|---|---|
| 22 | Enforce years 0001–9999 and verify year-zero errors and trip timestamp round-trips | **Not fully fixed**. The range checks are implemented. The full field-by-field and trip save/reopen matrix remains open. |
| 23 | Test Manila date boundaries for fuel, washes, and birthdates, including offline wash grace | **Fixed** |
| 24 | Pin clocks at Manila/UTC date boundaries and assert the affected fields | **Fixed** |
| 25 | Enforce manual date ceilings on the server and derive offline wash dates from accepted captures | **Fixed** |
| 26 | Validate changed fuel purchase dates and driver birthdates while allowing unrelated edits to legacy records | **Not fully fixed**. Implemented. The full frontend save, reject, and correct sequence is still open for both forms. |
| 27 | Keep open date pickers and validation current across Manila midnight | **Not fully fixed**. Implemented. The open-before-midnight and save-after-midnight regressions remain open for fuel, drivers, and shared wash forms. |
| 28 | Prevent a fuel note PATCH from overwriting a concurrent odometer correction | **Fixed** |
| 29 | Send a partial wash PATCH and preserve the photo while correcting a legacy date | **Fixed** |
| 30 | Run fuel, wash, and driver API and component suites | **Fixed** |
| 31 | Test future trip starts, corrections after completion, historical odometer checks, legacy edits, and retry at the stored start | **Not fully fixed**. The API future, history, and retry cases are covered. The full frontend legacy-edit and correction sequence remains open. |
| 32 | Enforce manual trip chronology and reject malformed wall-clock dates before conversion | **Not fully fixed**. Validation is implemented. The rendered February 31 field-error regression remains open. |
| 33 | Handle historical Manila offsets, skipped times, and repeated times | **Not fully fixed**. Historical formatter cases pass. Choosing a repeated-time occurrence and reopening the saved trip still needs a form-level regression. |
| 34 | Send a PATCH when only a repeated time’s offset changes and preserve unchanged timestamp precision | **Not fully fixed**. Implemented. The offset-only PATCH and reopen regression remains open. |
| 35 | Reject a start correction that invalidates a later trip’s odometer comparison | **Fixed** |
| 36 | Preserve the strictly-earlier rule for trips with identical starts | **Fixed** |
| 37 | Serialize competing trip-history writes for the same vehicle | **Fixed** |
| 38 | Preserve the online End Trip draft and allow retry when server time reaches the start | **Not fully fixed**. The API retry at equality is covered. The same-form retry with its original reading and photo still needs a regression. |
| 39 | Block a locally early offline end and preserve the original capture when editing a queued end | **Not fully fixed**. A new early attempt and its later retry are tested. The existing queued-end editor’s timestamp preservation lacks a direct regression. |
| 40 | Show original capture dates read-only in queued editors and replay a post-midnight wash | **Not fully fixed**. Implemented. The edited queued-wash replay across midnight remains open. |
| 41 | Keep the original capture and key when an online save falls back to the Outbox | **Not fully fixed**. The car wash timeout across midnight is covered. The slow-clock End Trip and both server receipt outcomes remain open as a complete test sequence. |
| 42 | Share uncertain-response handling, prioritize sign-in on malformed 401s, and keep definitive rejections in the form | **Fixed** |
| 43 | Classify future, expired, and before-start captures and retry eligible entries with their original upload | **Not fully fixed**. The recovery paths exist. The early-then-successful Retry sequence with the same upload still needs a regression. |
| 44 | Preserve ambiguous `FILE_CATEGORY_MISMATCH` entries and direct users to the office | **Not fully fixed**. Sender behavior is covered. The removed-upload and already-attached-upload cases still need separate end-to-end tests. |
| 45 | Block resubmitting or replacing the photo for an ambiguous entry through Edit and direct editor routes | **Not fully fixed**. The replacement guard is tested. The direct-route checks across all three editors remain open. |
| 46 | Re-read the queue when Retry happens after a sender has taken its snapshot | **Fixed** |
| 47 | Let Discard win during upload and prevent a discarded entry from being recreated | **Not fully fixed**. Discard during upload is tested. The discarded dependent end during start settlement still needs a regression. |
| 48 | Preserve an open editor’s draft when another tab retries, discards, or settles its entry | **Not fully fixed**. Revision and ownership protections are implemented. The cross-tab editor scenarios remain open. |
| 49 | Link dependent End Trip entries to the current server checklist ID when their start settles | **Not fully fixed**. Implemented. Late enqueue, an already-open end form, and discarded-start recovery still need their own regressions. |
| 50 | Count submitting entries as outstanding work and resume them with the original key | **Not fully fixed**. Implemented. The overlapping form save and reconnect/sign-in scenarios are only partially covered. |
| 51 | Recover an interrupted submission after app reopen without saving a duplicate | **Not fully fixed**. Recovery is implemented. The two app-close scenarios and dependent End Trip linkage still need end-to-end verification. |
| 52 | Offer Retry for legacy capture errors without a detail code | **Fixed** |
| 53 | Run checklist, trip, and Outbox suites | **Fixed** |
| 54 | Test Start, Complete, and partial PATCH against effective dates and verify rejected writes have no side effects | **Fixed** |
| 55 | Scope the lifecycle clock override and test same-day completion | **Fixed** |
| 56 | Enforce job order date ceilings and chronology, including omitted and explicitly cleared PATCH dates | **Fixed** |
| 57 | Recover from a cleared start date through the Complete dialogs and preserve the completion date | **Fixed** |
| 58 | Validate only changed job order dates and show Start and Complete errors on their fields | **Not fully fixed**. Implemented. The full older-order edit, correction, and draft-retention sequence still needs frontend coverage. |
| 59 | Handle compliance renewal overflow and accept typed dates through year 9999 | **Fixed** |
| 60 | Reject invalid initial compliance dates and focus Insurance for an Insurance-only error | **Fixed** |
| 61 | Open the correct Driver or Vehicle tab and focus the field with an API error | **Fixed** |
| 62 | Preserve historical compliance dates through save, display, and reopen | **Not fully fixed**. The API saves `1800-05-17` correctly and the formatter displays it correctly. Reopening it in the actual editor remains open. |
| 63 | Run job order and compliance API and component suites | **Fixed** |

## 3. Numeric limits and field errors

| # | Plan item | Status |
|---|---|---|
| 64 | Match fuel operand limits and retain invalid decimal drafts so users can correct them | **Fixed** |
| 65 | Round price per liter exactly once to the centavo | **Fixed** |
| 66 | Preserve exact fuel prices in workbook exports past the numeric precision limit | **Fixed** |
| 67 | Match job order preview price precedence, including saved snapshots for repeated linked parts | **Not fully fixed**. Implemented. Dedicated coverage for multiple linked lines and snapshot precedence remains open. |
| 68 | Check line, subtotal, and order overflow, and show accessible materials errors | **Not fully fixed**. Implemented. The exact-limit, each overflow type, and stale-price acceptance/rejection matrix remains open. |
| 69 | Show advisory stock overflow warnings and report transaction-time errors on the quantity field | **Fixed** |
| 70 | Show text limits while preserving trim-then-validate behavior and field focus | **Not fully fixed**. Limit guidance is implemented. Dialog-by-dialog verification remains open. |
| 71 | Reject embedded NUL characters in covered API and migration fields while allowing ordinary line breaks | **Fixed** |
| 72 | Run the affected numeric and text API and component suites | **Fixed** |

## 4. Remaining dialog boundaries

On December 21, the user approved keeping the existing search behavior for Job Orders, Spare Parts, Vendors, and Mechanics. Item 78 still requires the page-offset change and its tests.

| # | Plan item | Status |
|---|---|---|
| 73 | Validate the full upload extension before shortening the stored filename | **Fixed** |
| 74 | Paginate eligible driver and vehicle options and keep existing selections visible | **Not fully fixed**. Pagination and page-two examples are covered. The complete selection-retention matrix across all pickers remains open. |
| 75 | Keep the autofilled driver visible and preserve a manually selected driver when the vehicle changes | **Not fully fixed**. Page-two vehicle autofill, display, and submission are tested. The manual-selection-on-vehicle-change regression remains open. |
| 76 | Load older compliance history and initialize renewal from the latest active period without resetting the open draft | **Fixed** |
| 77 | Refresh history and latest-period caches after changes, including void-and-reopen | **Fixed** in the December 21 closure. Compliance tab and board regressions verify immediate renewal from the preceding active period after void. |
| 78 | Bound large page offsets and decide whether to add search caps | **Fixed** in the December 21 closure. Request offsets are bounded; the user approved keeping the existing search behavior. |

## Final verification and docs

On December 21, the user approved the December 20 implementation plan and this status as the closure baseline because the standalone audit was unavailable. The evidence below reconciles item 81 against that approved baseline.

| # | Plan item | Status |
|---|---|---|
| 79 | Run the affected suites and repository checks | **Fixed**. The December 21 closure rerun of `pnpm check --concurrency=1` passed (backend 309 and frontend 616 tests). `pnpm --dir backend run test:e2e --maxWorkers=1` passed 428 tests across 26 files. |
| 80 | Complete all browser scenarios for input limits, focus, legacy corrections, and Outbox retry | **Fixed**. The seeded desktop Chromium run passed all 13 cases, including five legacy corrections. Pixel 7 passed 11 cases; iPhone 14 passed four. The queued wash replay that failed in the combined run passed in an isolated Pixel 7 rerun after the test was fixed to consume the response before navigating. |
| 81 | Confirm compatibility and reconcile the original December 20 audit | **Fixed against the approved substitute baseline**. Tests cover partial PATCH, warning confirmations, and offline replay. The standalone audit remains unavailable; the user-approved implementation plan and status are reconciled in the evidence table below. |
| — | Update the OpenAPI contract, readable API spec, and test plan | **Fixed** |
| — | Update the data model, UI flows, and PRD | **Fixed** |

## December 21 closure evidence

The December 21 decisions in the [closure plan](2026-12-21-create-edit-input-validation-closure.md#decisions-approved-december-21) retain the existing search behavior and approve reconciliation against this status and the original implementation plan. Items already marked **Fixed** above retain their baseline disposition and are subject to the current repository and API reruns.

| Items | Regression and evidence |
|---|---|
| 7 | Imported plate and license correction and normalized Name error in `vehicle-form.test.tsx`, `driver-form.test.tsx`, and `directory-list.test.tsx`. |
| 11, 14 | `serializes a lookup at the rank limit with a concurrent %s` and tied-rank descending checks in `backend/test/lookups.e2e-spec.ts`. |
| 15, 19 | `reloads server order after $action is rejected with $status` and `reloads a list when the encoded request exceeds the local reorder limit` in `lookups-page.test.tsx`. |
| 22, 26, 27 | Field-specific calendar boundary tests in the fuel, car wash, driver, job order, and compliance API suites. Legacy edits and Manila midnight rollover in `fuel-form.test.tsx`, `driver-form.test.tsx`, and `car-wash-form.test.tsx`. |
| 31–34, 38 | `trip-form.test.tsx` covers legacy precision, future and chronology refusals, a skipped Manila time, an offset-only PATCH and reopening. The calendar exposes valid days only. `formatters.test.ts` covers invalid February 31 conversion. `end-trip-form.test.tsx` retries at the stored start with the original reading and photo. |
| 39–41, 43 | Capture preservation in `end-trip-form.test.tsx`, `car-wash-form.test.tsx`, and `queue-entry.test.ts`. The Pixel 7 tests replay a corrected wash, exercise both uncertain End Trip outcomes, and use Retry before and within the five-minute allowance. The API wash test pins the server before Manila midnight. The browser wash uses a past capture at 00:02 and advances the device clock before editing. |
| 44, 45, 48 | Checklist and wash API tests distinguish an orphaned upload from an already-attached one. `driver-offline.spec.ts` exercises both using real wash records, all three direct editor routes, and a two-tab Retry, Discard, and settlement matrix. `queue-entry.test.ts` covers the ownership guard. |
| 47, 49–51 | The sender suite covers a dependent End Trip queued after the snapshot or discarded before settlement, and resume after a network or authentication interruption. The Pixel 7 restart journeys cover both sides of the real API commit, an already-open end form linking to a settled start, a removed start leaving the draft for office recovery, and a second open tab observing the in-flight entry. |
| 58, 67, 68 | The job-order form and transition suites cover partial legacy edits, date error focus, saved linked-price snapshots, and the stale-price advisory and field error. `totals.test.ts` checks exact and overflowing line, subtotal, and order costs. `job-orders.e2e-spec.ts` checks the server's prices and centavo rounding. |
| 62, 70, 74, 75, 77 | The period dialog and history tests cover reopening the historical day and refreshing renewal after void. The Vehicle, Driver, User, Job Order, directory, and compliance tests cover trimmed text limits and invalid field focus. The User, Assign, Fuel, and Job Order suites exercise page-two selection and continued display after searching past the selected value. |
| 78 | `3a97a61` bounds request-derived offsets. `backend/src/common/pagination.spec.ts` covers the exact integer threshold. The Job Order, Lookup, and Vehicle API suites verify accepted empty pages, echo metadata and filtered counts. The search behavior is an explicit scope decision. |
| 79, 80 | `pnpm check --concurrency=1`: 35 backend unit files / 309 tests and 85 frontend files / 616 tests passed. `pnpm --dir backend run test:e2e --maxWorkers=1`: 26 files / 428 tests passed. Seeded Playwright: desktop Chromium 13 passed (Assignments, Compliance Renewal, Fuel Entry, Job Order Lifecycle, Job Orders, and five `legacy-validation.spec.ts` repairs); Pixel 7 11 passed (driver trip/wash and offline Outbox); iPhone 14 four passed (online driver trip/wash). The corrected queued-wash replay also passed alone on Pixel 7. The combined browser run initially had that one failure; the focused rerun passed after the response handling was corrected. |
| 81 | The original item numbers above and this evidence table reconcile the approved substitute baseline. The original standalone audit remains unavailable. |
