# Create and Edit Input Validation Status

Reviewed all **81 checklist items** in the [implementation plan](2026-12-20-create-edit-input-validation.md) against commit `9077a64` and the recorded test runs. **Fixed** means the implementation and requested checks are covered. **Not fully fixed** means some implementation or verification remains open. **Not fixed** means the item remains a follow-up.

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
| 77 | Refresh history and latest-period caches after changes, including void-and-reopen | **Not fully fixed**. Cache invalidation is implemented. Immediately reopening after voiding the newest active period still needs a regression. |
| 78 | Bound large page offsets and decide whether to add search caps | **Not fixed**. The plan places large offsets in a follow-up and calls for separate approval on the search caps. |

## Final verification and docs

On December 21, the user approved the December 20 implementation plan and this status as the closure baseline because the standalone audit was unavailable. Item 81 still requires reconciliation against that approved baseline and current test evidence.

| # | Plan item | Status |
|---|---|---|
| 79 | Run the affected suites and repository checks | **Fixed**. `pnpm check --concurrency=1` passed with 854 tests. The affected API run passed 286 tests, and all 18 compliance tests passed on follow-up. |
| 80 | Complete all browser scenarios for input limits, focus, legacy corrections, and Outbox retry | **Not fully fixed**. Ten Playwright tests passed on desktop Chromium and Pixel 7. The full legacy-record and Outbox Retry browser matrix remains open. |
| 81 | Confirm compatibility and reconcile the original December 20 audit | **Not fully fixed**. Tests cover partial PATCH, warning confirmations, and offline replay. The standalone audit is missing from the workspace, so reconciliation remains open. |
| — | Update the OpenAPI contract, readable API spec, and test plan | **Fixed** |
| — | Update the data model, UI flows, and PRD | **Fixed** |

The branch has passing test runs and substantial coverage. The full plan remains open.
