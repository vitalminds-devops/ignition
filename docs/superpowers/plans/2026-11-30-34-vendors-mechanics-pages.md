# Vendors and Mechanics Pages Implementation Plan

Deliver #34 (T-3.2) using the existing Next.js office shell, DataTable, form kit, and #33 API. Follow US-36, BR-33, the Vendor and Mechanic data models, the eight OpenAPI operations, UI flows §4.15, TC-36.1–TC-36.3, and the access matrix.

## Plan

- [ ] Obtain plan and redirect approval, then run `sync-docs` in plan mode.
- [ ] Add frontend tests for status filtering, role-sensitive actions, field validation and duplicate-name errors, and record data staying in the edit form after save errors. Add a Playwright spec covering create, search, edit, deactivate, and reactivate for both resources, with fixture data on an isolated local test database.
- [ ] Add the office `/vendors` and `/mechanics` routes and shared list and form components under `frontend/src/features/maintenance-directory/`. Use the existing sidebar links and ability checks. Show read-only lists to Viewers. Admins and Maintenance Officers get create buttons and Edit in each row’s ⋯ menu.
- [ ] Use URL-backed search, Active/Inactive/All filtering with Active as the initial view, pagination, and API-supported sorting. Keep inactive records reachable for reactivation.
- [ ] Use the existing single-form Dialog layout for create and edit, with a pinned footer and a scrollable body with its scrollbar hidden. Validate the §4.15 fields, show duplicate vendor errors on Name, restore focus to the opener, and refresh the list after saving. Offer the active switch on edit because the API creates records as active.
- [ ] Redirect legacy `/new` and `/{id}/edit` URLs to the corresponding list, subject to approval below. The approved UI flows define list-based management and no standalone record page.
- [ ] Merge latest `development` into the task branch and run typecheck, lint, unit tests, build, backend API tests, the new Playwright spec, and `sync-docs` in check mode. Verify both pages in a real browser via playwright-cli and capture desktop and phone screenshots for the PR. Request sign-in via a selectable prompt if needed.
- [ ] Open a Conventional Commit PR with `Closes #34`, test results, and screenshots. Squash-merge after all CI checks pass and the merge state is CLEAN. Then update local `development` and remove the task branch.

## Docs impact

Record the implemented list and dialog behavior in the issue’s change note. If approved, document the list redirects in UI flows and add the browser coverage to the test plan. The existing API, schema, and permissions cover this work.
