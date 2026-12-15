# Spare Parts Pages Implementation Plan

Deliver #36 (T-3.4) with the existing Next.js office UI, the #35 APIs, and the dialog patterns in DESIGN.md. The governing requirements are US-33–US-35, BR-31–BR-32, the SparePart and StockMovement models, UI flows §§4.13–4.14 and flow 10, and TC-33.1–TC-35.3.

## Approval and dependency

- [ ] Obtain approval and run `sync-docs` in plan mode. #35 returns 404 for a supplied job-order ID until #37. In #36, the Issue tab will accept a Company vehicle and omit the optional job-order picker. Wire the picker when the job-order list API is available.
- [ ] Obtain approval to extend the isolated Playwright CI fixtures with a Company vehicle for Issue and Return. Use the existing Maintenance Officer fixture for sign-in.

## Tests first

- [ ] Add component tests for the four movement forms, two-place decimals, insufficient stock, excessive returns, and retaining values on validation or API failure. Test that the Return picker offers only vehicles with a positive net issued quantity, including balances spread across ledger pages. Verify an idempotency key is retained for a retry and renewed for a new successful movement.
- [ ] Add a Chromium journey for catalog creation and edit, all four stock movement types, filtering, and the vehicle Parts tab. Use test-only data on the isolated local database and CI.

## Implement and verify

- [ ] Add list, detail, and legacy redirect routes under `frontend/src/app/(authenticated)/(office)/spare-parts/` and feature code under `frontend/src/features/spare-parts/`. Use the list’s documented columns, low-stock toggle, active/vendor/search filters, pagination, sortable API fields, and ⋯ menu. Redirect `/new` to the list and `/{id}/edit` to the record. Gate all controls using existing abilities.
- [ ] Build New and Edit dialogs with the shared form kit and active vendor pickers. Keep stock derived from the ledger. On the detail page, show the part card, active and low-stock states, and all documented ledger fields.
- [ ] Build a large Record movement dialog with Receive, Issue, Return, and Adjust tabs. Keep every tab mounted and the dialog height steady, hide scrollbars, and keep the footer visible. Show available or outstanding stock on the relevant tabs. Submit only the selected movement body using an idempotency key. Refresh catalog, part, ledger, and vehicle tab data after a save.
- [ ] Use the stock ledger for the Company vehicle profile’s Parts tab and show its issues and returns. Use existing read abilities and preserve the Personal vehicle tabs.
- [ ] Merge latest `development` before pushing. Run typecheck, lint, unit tests, build, backend API tests, the new Playwright spec, and `sync-docs` in check mode. Verify in visible Edge via playwright-cli and capture desktop and phone screenshots.
- [ ] Open a Conventional Commit PR with `Closes #36`, checks, and screenshots. Squash-merge after all CI checks succeed and GitHub reports CLEAN. Update local `development` and remove the task branch.

## Docs impact

Record the interim Issue tab behavior, legacy edit redirect, and new browser journey in UI flows, the test plan, and the task change note. The UI uses the existing API, database schema, and permissions.
