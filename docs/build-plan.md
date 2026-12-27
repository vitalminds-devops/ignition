# Build plan: Ignition (Vehicle Management System)

> Status: Approved · Version 0.21 · Updated 2026-12-27 · Based on PRD v3.9, tech design v0.10, data model v0.2, API spec v0.2 (contract 1.0.0), UI flows v0.5, test plan v0.3

## 1. Approach
- **Slicing:** priority modules first.
  - M0 lays the foundation.
  - M1 to M5 each deliver a usable vertical slice (backend, frontend, tests) that runs in local development and can be shown on staging: vehicles and papers, then drivers and fuel, then maintenance, then the drivers' phone flows, then dashboard and reports.
  - M6 hardens and releases. Go-live comes after M6. The legacy system keeps running until then, and stays read-only afterwards.
  - M7 adds guided tutorials after 1.0. One shared implementation supports page and action tutorials grouped by area.
- **Team:** one to three developers, varying over time. Tasks are listed in a workable order for one person. The "Depends on" column shows what can run in parallel when more people join; after M0, the backend and frontend tasks of a milestone can usually be split between people.
- **Cadence:** no sprints and no fixed dates. Work goes milestone by milestone, and target dates are set at sprint planning if needed.
- **Task size:** one PR each, half a day to two days. Every task:
  - starts with `start-task` on its own branch;
  - writes its tests (test plan case ids in Refs);
  - runs `sync-docs` when its plan has a Docs impact.
- **Playwright journeys** (test plan §5) are written inside the milestone that completes them, not saved for the end.

## 2. Milestones
| ID | Milestone | Goal | Target date | Exit criteria |
|---|---|---|---|---|
| M0 | Foundation | Running, secured skeleton on Windows with local PostgreSQL | TBD | CI green on `development`, three local health checks green, seeded Admin changes their temporary password and reaches the empty dashboard, and J1 passes with axe |
| M1 | Vehicles and papers | Users and lookups managed; vehicles registered; registration and insurance tracked with reminders | TBD | The acceptance criteria of T-1.1 to T-1.11 accepted in development (US-03 to US-13 and US-37, except those scheduled later: AC-03.3 in T-4.1; AC-06.1 to AC-06.4 with the profile tabs in M2 and later; AC-07.1 to AC-07.3 and AC-07.5 with assignments, job orders, fuel, checklists, and car washes; license reminders in US-13 with T-2.1); J5 passes; reminder email arrives in Mailpit |
| M2 | Drivers and fuel | Drivers with licenses, assignments, fuel usage with km/L | TBD | US-14 to US-16, US-25, US-26 accepted; J4 and J7 pass |
| M3 | Maintenance | Vendors, mechanics, spare parts with ledger, job orders with full lifecycle, receipts, PDF | TBD | US-17 to US-24, US-33 to US-36 accepted; J3 passes |
| M4 | Drivers' phone flows | Driver logins, trip checklists, car washes, flagged checklist to job order | TBD | US-27 to US-32 and AC-03.3 accepted; J2, J6, J9 pass on phone profiles |
| M5 | Insight | Dashboard, report previews and Excel exports, audit log, nightly consistency check | TBD | US-38 to US-40 accepted; J8 passes |
| M6 | Hardening and release | NFRs verified, UAT signed off, production live | TBD | Test plan §6 targets met; UAT signed off by the dev; production smoke tests pass; go-live checklist done |
| M7 | Post-1.0 onboarding | First-use tutorials for every signed-in page type and authorized action workflow | TBD | The coverage inventory matches the shipped pages and action workflows. US-44 and US-45 pass, including replay, reduced motion, input preservation, and no action execution without explicit user input |
| M8 | Post-1.0 changes | Client changes requested after go-live, shipped in the next release | TBD | Each task's acceptance criteria accepted in development |

## 3. Tasks

### M0. Foundation
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-0.1 | Set up branches, protection rules, and `development` as default | infra | – | git conventions | #2 |
| T-0.2 | Scaffold the backend with its cross-cutting pieces | backend | T-0.1 | tech design §3–4, NestJS pack | #3 |
| T-0.3 | Prisma, PostgreSQL, foundation tables, seed, and test database | backend | T-0.2 | data model §3, §7 | #4 |
| T-0.4 | Scaffold the frontend with theme and API client | frontend | T-0.1 | UI flows §2, §6, Next.js pack | #5 |
| T-0.5 | Docker images, server Compose stack, and Caddy | infra | T-0.3, T-0.4 | tech design §10, Docker standards | #6 |
| T-0.6 | CI pipeline for both apps | infra | T-0.3, T-0.4 | test plan §1, §8 | #7 |
| T-0.7 | CASL authorization: ability factory, guards, role rules | backend | T-0.3 | tech design §5, ADR-0003 | #8 |
| T-0.8 | Authentication: sessions, sign-in, profile, password | backend | T-0.7 | US-01, US-02, ADR-0002 | #9 |
| T-0.9 | Audit service with masked before/after diffs | backend | T-0.3 | F14, NFR-07 | #10 |
| T-0.10 | Scheduler and job run log | backend | T-0.8 | ADR-0006 | #11 |
| T-0.11 | File uploads and protected downloads | backend | T-0.7, T-0.9, T-0.10 | ADR-0004 | #12 |
| T-0.12 | App shell: sign-in, layouts, navigation, route protection | frontend | T-0.4, T-0.8 | US-01, US-02, UI flows §1–3 | #13 |
| T-0.13 | Shared form kit: uploads, confirmations, money and date inputs | frontend | T-0.11, T-0.12 | UI flows §4 | #14 |
| T-0.14 | Native Windows development setup and smoke checks | infra | T-0.5, T-0.6, T-0.12 | Local runbook | #15 |
| T-0.15 | Let the Prisma CLI read `.env.local` | infra | T-0.3, T-0.14 | backend README | #88 |

#### T-0.1: Set up branches, protection rules, and `development` as default
- **What:** Create `development` and `staging` from `main`, make `development` the default, and add labels for the planned issues.
- **Acceptance criteria:**
  - [x] `development`, `staging`, and `main` exist, with `development` as the default.
  - The developer waived branch protection and the test PR demonstrating enforced approval for this private repository.
- **Refs:** `.claude/rules/git-conventions.md`

#### T-0.2: Scaffold the backend with its cross-cutting pieces
- **What:**
  - `backend/` with NestJS 12 (ESM) per the pack: pnpm with a pinned `packageManager`, ESLint and Prettier (replacing oxlint), Vitest with `unplugin-swc`, and the `#src/` alias.
  - Config module with a Zod env schema.
  - Logging: `nestjs-pino` with redaction.
  - Request context: `nestjs-cls` with request id.
  - Global Zod validation pipe, response interceptor, and exception filter with the API error codes.
  - Shared pagination, money, and id schemas.
  - Health endpoints (`@nestjs/terminus`), Swagger in non-production only.
  - `helmet`, body size limits, and shutdown hooks.
- **Acceptance criteria:**
  - [ ] `GET /api/health/live` and `/ready` respond, and are public.
  - [ ] Missing env vars stop the app at startup.
  - [ ] Validation, not-found, and unexpected errors render the error envelope with `requestId`.
  - [ ] Typecheck, lint, and unit tests pass.
- **Refs:** API spec §1, `getHealthLive`, `getHealthReady`, tech design §9 (NFR-04), logging standards

#### T-0.3: Prisma, PostgreSQL, foundation tables, seed, and test database
- **What:**
  - Prisma 7 setup with `PrismaModule` (one client).
  - `docker-compose.dev.yml` (PostgreSQL and Mailpit) and `docker-compose.test.yml`.
  - The first migration: `users`, `sessions`, `lookup_values`, `system_settings`, `audit_logs` (with the INSERT/SELECT-only grant), `files`, `job_runs`.
  - Idempotent seed: settings, lookups from data model §7, and the first Admin from env with `mustChangePassword`.
  - A `test:e2e` script that resets the test database, plus test factories (user, lookup value, file).
- **Acceptance criteria:**
  - [ ] Migration SQL reviewed and committed. Seed runs twice without duplicates.
  - [ ] `pnpm run test:e2e` runs against the isolated test database.
- **Refs:** data model §3 (User, Session, LookupValue, SystemSettings, AuditLog, File, JobRun), §5, §7. Needs the dev's OK for the schema and migration.

#### T-0.4: Scaffold the frontend with theme and API client
- **What:**
  - `frontend/` with Next.js App Router per the pack: pnpm, ESLint and Prettier, Tailwind.
  - Initialize shadcn/ui with the light grayscale theme from UI flows §6, using Geist Sans and status cues conveyed through labels, icons, and visual weight.
  - API client in `src/lib`: base URL, credentials, `X-Request-Id`, CSRF header, envelope unwrapping, typed `ApiError`.
  - TanStack Query provider, `src/lib/env.ts` with Zod, `/healthz`.
  - Vitest with Testing Library and MSW, excluding `e2e/`.
  - Playwright config with desktop Chromium, Pixel 7, iPhone 14, and a full-browser project.
- **Acceptance criteria:**
  - [ ] Dev server runs. A sample component test and a sample Playwright test pass.
  - [ ] The API client unit tests cover the data, list, and error envelopes.
- **Refs:** UI flows §2, §6, frontend standards. Installing shadcn components needs the dev's OK.

#### T-0.5: Docker images, server Compose stack, and Caddy
- **What:** Multi-stage Dockerfiles for backend (with Prisma client and a migrate stage) and frontend (standalone); `docker-compose.yml` with `caddy`, `web`, `api`, `postgres` (named volumes for data and uploads, healthchecks, log rotation, memory limits); Caddyfile routing `/api` and `/`, TLS, HSTS; `.env.example` with every variable from tech design §10.
- **Acceptance criteria:**
  - [ ] `docker compose up` locally serves the web and API behind Caddy on one origin.
  - [ ] Images run as non-root and contain no `.env`.
- **Refs:** tech design §2, §10, Docker standards. Editing Compose, Dockerfiles, and `.env.example` needs the dev's OK.

#### T-0.6: CI pipeline for both apps
- **What:** GitHub Actions on PRs to `development`:
  - Per app: frozen install, typecheck, lint, unit tests, and build.
  - Backend API tests with a PostgreSQL service.
  - Playwright against the built apps.
  - `pnpm audit --prod`.
  - A weekly full-browser Playwright workflow.
- **Acceptance criteria:**
  - [x] `Ignition CI` reports the required jobs. The developer checks CI before merging.
  - The developer waived GitHub enforcement of required checks and the merge-blocking demonstration alongside branch protection.
- **Refs:** test plan §1, §8. Editing CI workflows needs the dev's OK.

#### T-0.7: CASL authorization: ability factory, guards, role rules
- **What:**
  - `src/authz/`: actions union, subjects, `casl-prisma.ts` wrapper, `AbilityFactory`.
  - `role-permissions.ts` for all five roles and every subject in tech design §5, including the approval flag (approve, return, and read of `JobOrder`), driver ownership conditions, field rules on `Driver`, and the self-approval `cannot`.
  - `PoliciesGuard` with `@Can`, `@AnyUser`, `@Public`, failing closed.
  - CASL extension on the Prisma client.
- **Acceptance criteria:**
  - [ ] Unit permission matrix per role and subject: allowed, denied, conditions, fields.
  - [ ] A route without a declared permission is rejected.
- **Refs:** tech design §5, ADR-0003, test plan §4, TC-03.5, TC-20.4, TC-20.5, TC-25.4, TC-30.2, TC-30.3, TC-39.4 (unit parts)

#### T-0.8: Authentication: sessions, sign-in, profile, password
- **What:**
  - Endpoints: `POST /auth/login`, `/auth/logout`, `GET /auth/me` (user, packed rules, CSRF token, counts as zero placeholders), `PATCH /auth/profile`, `POST /auth/password`.
  - argon2id hashing.
  - Session table logic: idle and absolute expiry, Driver lifetime, revocation.
  - CSRF guard, `mustChangePassword` guard, Origin check, and the throttler on login.
- **Acceptance criteria:**
  - [ ] TC-01.1 to TC-01.5, TC-02.1 to TC-02.3, TC-SESS-01, TC-CSRF-01, TC-MUST-01 pass.
- **Refs:** US-01, US-02, BR-02, BR-03, ADR-0002, `login`, `logout`, `getMe`, `updateProfile`, `changePassword`

#### T-0.9: Audit service with masked before/after diffs
- **What:** `AuditService.record(tx, …)` writing in the caller's transaction; field diff builder; masking of personal fields (last 4 characters); `@Audit` decorator for simple routes; a formatter that turns entries into plain-word `HistoryEntry` items.
- **Acceptance criteria:**
  - [ ] Unit tests for diffing and masking (TC-40.4).
  - [ ] A rolled-back transaction leaves no audit row.
  - [ ] The app role can't update or delete audit rows (TC-AUD-01).
- **Refs:** F14, AC-40.1, AC-40.4, AC-40.5, NFR-07

#### T-0.10: Scheduler and job run log
- **What:** `@nestjs/schedule` with the Asia/Manila time zone; a `JobRunsService` (one row per job and date, statuses, attempts) with an idempotent `runOnce` helper; the first job is session cleanup at 03:00.
- **Acceptance criteria:**
  - [ ] Two parallel triggers of the same daily job run it once (unit and API).
  - [ ] Session cleanup deletes only sessions expired more than 7 days ago.
- **Refs:** ADR-0006, tech design §8, TC-JOB-01 (infra part)

#### T-0.11: File uploads and protected downloads
- **What:**
  - `POST /files` with Multer: per-category size limits and real type check via `file-type` (needs the dev's OK to install). SVG and HTML are refused.
  - Random storage keys on `UPLOADS_DIR` and `sharp` thumbnails (approve its install script).
  - `GET /files/{id}` and `/thumbnail`, served through an owning-record resolver registry that modules register into, with Content-Disposition and nosniff.
  - Category check on create rights.
  - Orphan cleanup job at 03:30.
- **Acceptance criteria:**
  - [ ] TC-FILE-01 and TC-FILE-02 pass (a renamed executable is refused; an unowned file returns 404).
  - [ ] Files a record doesn't reference are deleted after 24 h.
- **Refs:** ADR-0004, NFR-03, `uploadFile`, `downloadFile`, `downloadFileThumbnail`

#### T-0.12: App shell: sign-in, layouts, navigation, route protection
- **What:**
  - Pages: `/login`, `/change-password`, `/profile`.
  - Route protection in middleware and server layouts (redirects, safe `next` parameter).
  - Office layout: grouped sidebar from the CASL rules, header with search placeholder, bell, and user menu.
  - Driver layout: bottom tab bar under `/m`.
  - Ability provider from `/auth/me`.
  - Standard state components: EmptyState, ErrorState, ForbiddenState, not-found.
  - DataTable, FilterBar with URL state, Pagination, and sonner toasts.
- **Acceptance criteria:**
  - [ ] Office and Driver sign-in land on their homes. Forced password change blocks navigation.
  - [ ] J1 (`e2e/auth.spec.ts`) passes with axe.
  - [ ] Component tests cover navigation filtering per role.
- **Refs:** US-01, US-02, AC-01.1, AC-02.3, UI flows §1–3, flow 1, TC-01.1, TC-02.3

#### T-0.13: Shared form kit: uploads, confirmations, money and date inputs
- **What:**
  - FileUploadField and CameraField: resize to 1600 px JPEG in the browser, upload through `POST /files`, show progress, retry.
  - ConfirmWarningsDialog, which resends with `confirmWarnings`.
  - Idempotency-key hook.
  - Money and decimal inputs, Combobox picker, Date picker.
  - Formatters for dates, money, liters, and odometer in Asia/Manila and en-PH.
  - Form error mapping from `error.details`.
- **Acceptance criteria:**
  - [ ] Component tests for each part, including a failed upload keeping the other form values (NFR-11) and the formatting cases from test plan §6 (NFR-12).
- **Refs:** UI flows §4 (shared behaviors), API spec §1 (uploads, confirmations, idempotency)

#### T-0.14: Native Windows development setup and smoke checks
- **What:** Run the apps and PostgreSQL directly on Windows, with pgAdmin for database administration. Follow [the runbook](runbooks/deploy.md) and check health manually. The developer waived the dev VPS and Uptime Kuma for this workflow. Docker is used for staging and production deployments.
- **Acceptance criteria:**
  - [x] The local web health, API liveness, and API readiness endpoints return HTTP 200.
  - [x] The seeded Admin signs in, changes the temporary password, and reaches the empty dashboard. The developer confirmed the full flow.
- **Verification:** [Development CI](https://github.com/vitalminds-devops/ignition/actions/runs/45942255054) passed on commit `4c6c5d6`, including both J1 journeys with axe. All three Windows health endpoints returned HTTP 200 with `"status":"ok"`.
- **Refs:** tech design §10, §11, Docker standards. Claude writes the runbook; the dev deploys.

#### T-0.15: Let the Prisma CLI read `.env.local`
- **What:** `backend/prisma.config.ts` loads `.env.local`, then `.env`, when they exist, so local Prisma commands run as `pnpm exec prisma migrate dev`, `pnpm exec prisma db seed`, and `pnpm exec prisma migrate reset --force`. Variables already set win, so servers, Docker, and CI are unchanged. The backend README uses these commands.
- **Acceptance criteria:**
  - [x] With `.env.local` present, `pnpm exec prisma migrate status` reaches the local database.
  - [x] Without either file, only real env vars are read.
  - [x] The README shows the pnpm commands for migrate, seed, and reset.
- **Verification:** PR #90 merged with CI green (backend, frontend, Playwright, Docker smoke).
- **Refs:** backend README, Prisma 7 configuration. Added at sprint planning 2026-11-30 from planning issue #88.

### M1. Vehicles and papers
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-1.1 | Users API | backend | T-0.9 | US-03 | #16 |
| T-1.2 | User administration pages | frontend | T-1.1, T-0.13 | US-03 | #17 |
| T-1.3 | Lookups and settings API | backend | T-0.9 | US-37, BR-09 | #18 |
| T-1.4 | Lookups and settings pages | frontend | T-1.3, T-0.13 | US-37 | #19 |
| T-1.5 | Vehicles API with derived and manual status | backend | T-1.3 | US-04, US-05, US-07, US-08 | #20 |
| T-1.6 | Vehicle list and form pages | frontend | T-1.5, T-1.4 | US-04, US-05, US-08 | #21 |
| T-1.7 | Compliance periods API and compliance status | backend | T-1.5, T-0.11 | US-09 to US-12 | #22 |
| T-1.8 | Vehicle profile, compliance tab, and compliance board | frontend | T-1.6, T-1.7 | US-06, US-09 to US-12 | #23 |
| T-1.9 | Reminders API, mail module, and daily digest | backend | T-1.7, T-0.10 | US-13 | #24 |
| T-1.10 | Expiring page, reminder bell, and settings run status | frontend | T-1.9, T-1.8 | US-13 | #25 |
| T-1.11 | Design system and Users redesign | frontend | T-1.2, T-0.13 | UI flows §3 `/admin/users*`, §4.2, §6, `DESIGN.md` | #87 |
| T-1.12 | Preview and download compliance documents | frontend, backend | T-0.11, T-1.8 | AC-12.2 to AC-12.4, ADR-0004 | |

#### T-1.1: Users API
- **What:** `/users` list, create, get, update; deactivate and activate; reset password. Covers unique username (lowercased), the last-Admin guard, and the approval flag rules (BR-04). Session revocation on deactivation and reset. Audited. Driver linking (AC-03.3) comes in T-4.1.
- **Acceptance criteria:**
  - [ ] TC-03.1, TC-03.2, TC-03.4 to TC-03.6, TC-01.4, TC-BR-01, TC-BR-04 pass.
  - [ ] Access matrix rows for `/users*` pass.
- **Refs:** US-03, BR-01, BR-03, BR-04, `listUsers`, `createUser`, `getUser`, `updateUser`, `deactivateUser`, `activateUser`, `resetUserPassword`

#### T-1.2: User administration pages
- **What:** `/admin/users`, `/admin/users/new`, `/admin/users/{id}`, with the user form (UI flows §4.2, without the driver link yet), deactivate and activate dialogs, and the reset-password dialog that shows the temporary password once.
- **Acceptance criteria:**
  - [ ] Component tests for the form validation and the LAST_ADMIN error.
  - [ ] Empty, error, and forbidden states.
- **Refs:** US-03, UI flows `/admin/users*`, §4.2

#### T-1.3: Lookups and settings API
- **What:** `/lookups` (list for all roles; create and update for Admin, with `nameKey` uniqueness per type and deactivate) and `/settings` (get and update the reminder window and send time; last run included once T-1.9 lands). A shared lookup-reference validator (type match, active) for other modules.
- **Acceptance criteria:**
  - [ ] TC-37.1, TC-37.2, TC-BR-34 pass.
  - [ ] Settings validation 1–180 days.
- **Refs:** US-37, BR-09, BR-33 to BR-35, `listLookups`, `createLookup`, `updateLookup`, `getSettings`, `updateSettings`

#### T-1.4: Lookups and settings pages
- **What:** `/admin/lookups`, with tabs per type, inline add, rename, reorder, and deactivate. `/admin/settings` with the settings form.
- **Acceptance criteria:**
  - [ ] A duplicate name shows on the field.
  - [ ] Deactivated values are hidden from pickers but shown on records.
- **Refs:** US-37, UI flows `/admin/lookups`, `/admin/settings`, §4.15

#### T-1.5: Vehicles API with derived and manual status
- **What:**
  - Migration for `vehicles` with the ownership CHECKs.
  - Endpoints: create (company and personal), list (filters), get (header data), update; set and clear manual status; history.
  - `plateKey` uniqueness on create and edit.
  - `VehiclesService.recalculateStatus(vehicleId, tx)`, with manual status now and hooks ready for assignments and job orders.
  - Effective status, `getLatestOdometer` (sources added later), and the Disposed guard helper.
- **Acceptance criteria:**
  - [ ] TC-04.1 to TC-04.3, TC-05.1, TC-05.2, TC-07.4, TC-07.5, TC-08.1, TC-BR-05, TC-BR-07 (unit), TC-DB-02 (vehicle part) pass.
  - [ ] Disposing a vehicle with open work is refused (TC for the BR-07 edge case).
- **Refs:** US-04, US-05, US-07, US-08, BR-05 to BR-07a, data model Vehicle, `listVehicles`, `createVehicle`, `getVehicle`, `updateVehicle`, `setVehicleManualStatus`, `clearVehicleManualStatus`, `getVehicleHistory`

#### T-1.6: Vehicle list and form pages
- **What:** `/vehicles` (Company and Personal tabs, filters in the URL, status badge, compliance column placeholder), `/vehicles/new`, and `/vehicles/{id}/edit`, with the vehicle form (§4.3) that switches field sets by ownership and locks ownership on edit.
- **Acceptance criteria:**
  - [ ] Component tests: field sets per ownership, plate conflict error on its field, ownership locked on edit (TC-05.2).
- **Refs:** US-04, US-05, US-08, UI flows `/vehicles`, §4.3

#### T-1.7: Compliance periods API and compliance status
- **What:**
  - Migration for `compliance_periods` with the `btree_gist` exclusion constraint.
  - Endpoints: list, create, update, and void periods, plus `/compliance`.
  - BR-08 compliance calculator as a pure unit with an injectable clock.
  - Compliance in vehicle responses and list filters.
  - Vehicle create with `initialPeriods` in one transaction.
  - Document file access registered with the files resolver.
- **Acceptance criteria:**
  - [ ] TC-04.4, TC-09.1 to TC-09.4, TC-10.1, TC-10.2, TC-11.1, TC-11.2, TC-12.1, TC-12.2, TC-08.2 (API part), TC-BR-08, TC-BR-10, TC-DB-01 pass.
- **Refs:** US-09 to US-12, BR-08 to BR-11, `listCompliance`, `listVehiclePeriods`, `createVehiclePeriod`, `updatePeriod`, `voidPeriod`

#### T-1.8: Vehicle profile, compliance tab, and compliance board
- **What:**
  - `/vehicles/{id}`: header, actions (edit, manual status dialog), tab framework with `?tab=`, Compliance tab (timelines, period dialog §4.6 with renewal defaults, void dialog), History tab (HistoryList).
  - `/compliance` board.
  - ComplianceBadge and VehicleStatusBadge.
  - Disposed banner.
- **Acceptance criteria:**
  - [ ] J5 (`e2e/compliance-renewal.spec.ts`) passes.
  - [ ] Component tests for the badges (TC-08.2) and the period form.
- **Refs:** US-06, US-07, US-09 to US-12, UI flows `/vehicles/{id}`, `/compliance`, flows 2 and 3

#### T-1.9: Reminders API, mail module, and daily digest
- **What:**
  - `/reminders` and `/reminders/summary` (registration and insurance now, licenses added in T-2.1).
  - `mail` module: `MailSender` interface, `SmtpMailSender`, MJML templates, `MAIL_REDIRECT_TO`.
  - Reminder digest job: 07:00, then every 30 minutes until 18:00, idempotent, with retries.
  - Reminder count in `/auth/me` counts.
  - Last run in `/settings`.
- **Acceptance criteria:**
  - [ ] TC-13.1 to TC-13.4 and TC-JOB-01 pass. The email lands in Mailpit in the API test.
  - [ ] Digest content has no personal data beyond names and plates (BR-13).
- **Refs:** US-13, BR-12, BR-13, ADR-0005, ADR-0006, `listReminders`, `getReminderSummary`

#### T-1.10: Expiring page, reminder bell, and settings run status
- **What:** `/expiring` with kind tabs; header bell with the count; settings page shows the last reminder run and its failure alert.
- **Acceptance criteria:**
  - [ ] Component test for the bell (TC-13.1). Empty state shows the reminder window.
- **Refs:** US-13, UI flows `/expiring`, `/admin/settings`

#### T-1.11: Design system and Users redesign
- **What:** Apply the approved design direction (`DESIGN.md`, UI flows §6 v0.3) to the shared frontend:
  - tokens (neutrals, status icon colors, radii, motion);
  - shadcn components restyled to the Mixed shape, plus Field, Avatar, Breadcrumb, Spinner, Sonner, ButtonGroup, and Checkbox;
  - `StatusBadge`, `PlateChip`, `AppLogoMark`, and the `DetailCard` rows;
  - the dialog anatomy;
  - the shadcn data-table pieces (sortable headers, faceted filters, `DataTablePagination`).

  On top of that, the Users pages are redesigned: Add and Edit dialogs, row actions, and a read-only detail page. Sign-in, change password, profile, and the shell are restyled.
- **Acceptance criteria:**
  - [x] TC-UI-01 to TC-UI-04 pass.
  - [x] J1 passes with axe.
  - [x] `DESIGN.md` documents Forms, Dialogs, Data tables, Detail pages, Badges, and Buttons for later pages.
- **Verification:** PR #89 merged with CI green (backend, frontend, Playwright, Docker smoke).
- **Refs:** US-03, UI flows §3 `/admin/users*`, §4.2, §6, test plan TC-UI-01 to TC-UI-04, `DESIGN.md`. Added at sprint planning 2026-11-30 from planning issue #87.

#### T-1.12: Preview and download compliance documents
- **What:** Add a document preview and a separate download action to registration and insurance periods in the vehicle's Compliance tab. Serve both through the private file API with its existing owning-record access checks.
- **Acceptance criteria:**
  - [ ] **View document** previews PDF, JPG, and PNG attachments inside Ignition without starting a download. Cover registration and insurance, including documents on voided periods.
  - [ ] **Download** saves the original file under its original filename independently of the preview.
  - [ ] Unauthenticated users and users who cannot read the owning record cannot preview or download the file. Verify both actions with TC-12.2 and retain the protected-file and voided-period coverage in TC-FILE-02 and TC-BR-10.
- **Refs:** AC-12.2 to AC-12.4, UI flows §3 `/vehicles/{id}` and §4.6, ADR-0004, `docs/nodexmon/manual-test-scenarios.md` (compliance document step). Added by CR 2026-12-05 as a follow-up to T-1.8 (#23).

### M2. Drivers and fuel
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-2.1 | Drivers API with licenses and field rules | backend | T-1.9, T-0.11 | US-25 | #26 |
| T-2.2 | Driver pages | frontend | T-2.1, T-1.8 | US-25 | #27 |
| T-2.3 | Assignments API | backend | T-2.1, T-1.5 | US-26 | #28 |
| T-2.4 | Assignment dialog, page, and history tabs | frontend | T-2.3, T-2.2 | US-26 | #29 |
| T-2.5 | Fuel API with odometer rules and idempotency keys | backend | T-2.1, T-1.3 | US-14 to US-16 | #30 |
| T-2.6 | Fuel pages | frontend | T-2.5, T-1.8 | US-14 to US-16 | #31 |
| T-2.7 | Vehicle summary (km/L) and profile Overview and Fuel tabs | fullstack | T-2.5, T-2.6 | AC-06.2 | #32 |

#### T-2.1: Drivers API with licenses and field rules
- **What:**
  - Migration for `drivers`, plus the `users.driverId` FK and the role/driver CHECK.
  - Endpoints: list, create, get, update; activate; anonymize (Admin, inactive only); history.
  - `licenseKey` uniqueness and E.164 contact numbers.
  - License image file access (Admin and Fleet Officer only) and field-level read rules.
  - License items in reminders and the digest.
  - Deactivation: revokes the linked user's sessions here. Ending the current assignment is added in T-2.3.
- **Acceptance criteria:**
  - [ ] TC-25.1 to TC-25.4, NFR-08 anonymize test, and the driver field rows of the access matrix pass.
- **Refs:** US-25, BR-25, NFR-08, `listDrivers`, `createDriver`, `getDriver`, `updateDriver`, `deactivateDriver`, `activateDriver`, `anonymizeDriver`, `getDriverHistory`

#### T-2.2: Driver pages
- **What:** `/drivers` (row ⋯ menu with Edit and View details) and `/drivers/{id}` (masked fields per role, license images for allowed roles, deactivate, activate, and anonymize dialogs), with the New driver and Edit Dialogs (§4.7: Person and License tabs). `/drivers/new` and `/drivers/{id}/edit` redirect to the list and the driver.
- **Acceptance criteria:**
  - [ ] Component tests: masked view for a Maintenance Officer, contact number format, license date order.
- **Refs:** US-25, UI flows `/drivers*`, §4.7

#### T-2.3: Assignments API
- **What:**
  - Migration with partial unique indexes.
  - `GET /assignments`, `POST /assignments` (assign or transfer with the expected ids, LICENSE_EXPIRED confirmation), `POST /assignments/{id}/end`.
  - Derived status hook (Assigned or Available).
  - Driver deactivation ends the assignment (AC-25.5).
  - Current driver and vehicle in the vehicle and driver responses.
- **Acceptance criteria:**
  - [ ] TC-25.5, TC-26.1 to TC-26.6, TC-07.2, TC-07.3, TC-BR-24 (including racing requests), TC-CONF-01 (LICENSE_EXPIRED) pass.
- **Refs:** US-26, AC-25.5, BR-24, BR-25, `listAssignments`, `createAssignment`, `endAssignment`

#### T-2.4: Assignment dialog, page, and history tabs
- **What:** The assign/transfer dialog (§4.8) on the driver page and the vehicle profile, the release dialog, `/assignments` history, the vehicle Assignments tab, and the driver assignment history.
- **Acceptance criteria:**
  - [ ] J7 (`e2e/assignments.spec.ts`) passes.
  - [ ] ASSIGNMENT_CHANGED shows the refresh message.
- **Refs:** US-26, UI flows `/assignments`, §4.8, flow 9

#### T-2.5: Fuel API with odometer rules and idempotency keys
- **What:**
  - Migration for `fuel_entries` with the consumer CHECKs.
  - Endpoints: create, list (filters and `meta.totals`), get, update.
  - Odometer order against both neighbors, ODOMETER_JUMP confirmation, and price per liter.
  - Fuel readings feed `getLatestOdometer`.
  - **Idempotency-Key support:** an `idempotency_keys` table (user, key, method, path, status, response, 24 h expiry) and an interceptor, used here first.
- **Docs impact:** the data model adds `IdempotencyKey`, via `sync-docs`.
- **Acceptance criteria:**
  - [ ] TC-14.1 to TC-14.6, TC-15.1, TC-15.2, TC-16.1, TC-BR-16 (fuel), TC-BR-17, TC-IDEM-01 (fuel), TC-CONF-01 (ODOMETER_JUMP) pass.
- **Refs:** US-14 to US-16, BR-14 to BR-17, `listFuelEntries`, `createFuelEntry`, `getFuelEntry`, `updateFuelEntry`. Schema change needs the dev's OK.

#### T-2.6: Fuel pages
- **What:** `/fuel` (filters, totals strip, Missing invoice badge, row ⋯ menu with Edit, View details, and quick "Add invoice") and `/fuel/{id}` (details), with the New fuel entry and Edit Dialogs (§4.9: one `lg` Dialog, live price per liter, last odometer hint), also opened from the vehicle profile's Record fuel with the vehicle prefilled. `/fuel/new` redirects to `/fuel`.
- **Acceptance criteria:**
  - [ ] J4 (`e2e/fuel-entry.spec.ts`) passes with axe.
  - [ ] Component tests for consumer switching and decimal inputs.
- **Refs:** US-14 to US-16, UI flows `/fuel*`, §4.9, flow 4

#### T-2.7: Vehicle summary (km/L) and profile Overview and Fuel tabs
- **What:** `GET /vehicles/{id}/summary`, with the BR-15 km/L calculator as a unit (maintenance totals return zero until M3), plus the profile Overview tab (range picker, fuel-by-month chart) and the Fuel tab. Personal vehicles show only Overview, Fuel, and History.
- **Acceptance criteria:**
  - [ ] TC-06.1, TC-06.2, TC-BR-15 pass.
- **Refs:** AC-06.1, AC-06.2, BR-15, `getVehicleSummary`

### M3. Maintenance
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-3.1 | Vendors and mechanics API | backend | T-0.9 | US-36 | #33 |
| T-3.2 | Vendors and mechanics pages | frontend | T-3.1, T-0.13 | US-36 | #34 |
| T-3.3 | Spare parts and stock ledger API | backend | T-3.1, T-2.5 | US-33, US-34 | #35 |
| T-3.4 | Spare parts pages and stock movement dialog | frontend | T-3.3, T-3.2 | US-33 to US-35 | #36 |
| T-3.5 | Job orders API: numbering, create, edit, materials, lists | backend | T-3.3, T-2.3 | US-17, US-18, US-24 | #37 |
| T-3.6 | Job order lifecycle and approval API | backend | T-3.5 | US-19 to US-21 | #38 |
| T-3.7 | Job order receipts and PDF | backend | T-3.6, T-0.11 | US-22, US-23 | #39 |
| T-3.8 | Job order list and form pages | frontend | T-3.5, T-3.4 | US-17, US-18, US-24 | #40 |
| T-3.9 | Job order detail page, actions, receipts, and approvals | frontend | T-3.7, T-3.8 | US-19 to US-23 | #41 |

#### T-3.1: Vendors and mechanics API
- **What:** Migrations with the `vendor_code_seq` sequence default; `/vendors` and `/mechanics` list, create, get, update (deactivate through `isActive`); `nameKey` uniqueness that doesn't fail on unchanged edits.
- **Acceptance criteria:**
  - [ ] TC-36.1 to TC-36.3 pass, plus their access matrix rows.
- **Refs:** US-36, BR-33, `listVendors`, `createVendor`, `getVendor`, `updateVendor`, `listMechanics`, `createMechanic`, `getMechanic`, `updateMechanic`

#### T-3.2: Vendors and mechanics pages
- **What:** `/vendors` and `/mechanics` lists with create and edit dialogs (§4.15).
- **Acceptance criteria:**
  - [ ] Duplicate vendor name shown on its field; inactive entries filtered.
- **Refs:** US-36, UI flows `/vendors`, `/mechanics`

#### T-3.3: Spare parts and stock ledger API
- **What:**
  - Migrations for `spare_parts` (`spare_part_code_seq`, `current_stock` CHECK) and `stock_movements` (sign CHECKs).
  - Parts: list, create, get, update, history.
  - `POST /stock-movements` (receive, issue, return, adjust) with a row lock and stock-after, plus `GET /stock-movements`.
  - Return limit per vehicle, low stock, idempotency keys.
  - `SparePartsService.issueForJobOrder(lines, tx)` for T-3.6.
- **Acceptance criteria:**
  - [ ] TC-33.1, TC-33.2, TC-34.1 to TC-34.6, TC-35.1 to TC-35.3, TC-BR-31 (parallel issues), TC-IDEM-01 (stock) pass.
- **Refs:** US-33 to US-35, BR-31, BR-32, `listSpareParts`, `createSparePart`, `getSparePart`, `updateSparePart`, `getSparePartHistory`, `listStockMovements`, `createStockMovement`

#### T-3.4: Spare parts pages and stock movement dialog
- **What:** `/spare-parts` (low-stock toggle, row ⋯ menu) and `/spare-parts/{id}` (part card, ledger, movement dialog with Receive, Issue, Return, Adjust tabs, §4.14), with the New spare part and Edit Dialogs (§4.13), and the vehicle profile Parts tab. `/spare-parts/new` redirects to `/spare-parts`.
- **Acceptance criteria:**
  - [ ] Component tests for each movement type's validation and the INSUFFICIENT_STOCK message.
- **Refs:** US-33 to US-35, UI flows `/spare-parts*`, §4.13, §4.14, flow 10

#### T-3.5: Job orders API: numbering, create, edit, materials, lists
- **What:**
  - Migrations for `job_orders`, `job_order_materials`, `job_order_events`, `document_counters`.
  - Per-year numbering with `UPDATE … RETURNING`.
  - Create (Draft), get (with `allowedActions`), update with material replace in one transaction, Decimal totals.
  - List filters including `awaitingMyApproval`.
  - ODOMETER_BELOW_LATEST confirmation and company-only, non-disposed vehicle checks.
- **Acceptance criteria:**
  - [ ] TC-17.1 to TC-17.3, TC-18.1 to TC-18.3, TC-24.1, TC-BR-19, TC-NUM-01 (20 parallel creates) pass.
- **Refs:** US-17, US-18, US-24, BR-18, BR-19, `listJobOrders`, `createJobOrder`, `getJobOrder`, `updateJobOrder`

#### T-3.6: Job order lifecycle and approval API
- **What:**
  - The transition table as a pure unit, with conditional updates (409 JOB_ORDER_STATE_CHANGED).
  - Endpoints for submit, return, approve, start, hold, resume, complete, cancel, plus `/events`.
  - Self-approval refusal.
  - Approval reset on scope or cost changes (APPROVAL_WILL_RESET).
  - Events written on every change.
  - Derived status hook (Under repair or Under maintenance).
  - Stock issue at completion in the same transaction.
  - Lock after Completed or Cancelled.
  - The awaiting-approval count in `/auth/me`.
- **Acceptance criteria:**
  - [ ] TC-19.1, TC-19.2, TC-20.1 to TC-20.5, TC-21.1 to TC-21.7, TC-07.1, TC-BR-21 to TC-BR-23 pass.
- **Refs:** US-19 to US-21, BR-20 to BR-23, `submitJobOrder`, `returnJobOrder`, `approveJobOrder`, `startJobOrder`, `holdJobOrder`, `resumeJobOrder`, `completeJobOrder`, `cancelJobOrder`, `listJobOrderEvents`, `getJobOrderHistory`

#### T-3.7: Job order receipts and PDF
- **What:** Receipts list, attach (1–10, all or nothing, category check), and remove (blocked on Completed and Cancelled), with receipt file access registered with the files resolver. `GET /job-orders/{id}/pdf` with pdfmake: one A4 page with details, materials, totals, approval, and signature lines. Maintenance totals added to the vehicle summary.
- **Acceptance criteria:**
  - [ ] TC-22.1 to TC-22.3, TC-23.1, TC-06.3, TC-PDF-01 pass.
- **Refs:** US-22, US-23, AC-06.3, `listJobOrderReceipts`, `attachJobOrderReceipts`, `removeJobOrderReceipt`, `getJobOrderPdf`

#### T-3.8: Job order list and form pages
- **What:** `/job-orders` (status chips, "Awaiting my approval" tab), `/job-orders/new` (`?vehicleId` prefill), and `/job-orders/{id}/edit`, with the MaterialsEditor (part picker fills name, unit, and price; live totals).
- **Acceptance criteria:**
  - [ ] Component tests for the MaterialsEditor totals and the APPROVAL_WILL_RESET confirmation.
- **Refs:** US-17, US-18, US-24, UI flows `/job-orders*`, §4.10

#### T-3.9: Job order detail page, actions, receipts, and approvals
- **What:**
  - `/job-orders/{id}`: stepper, return-note alert, materials table, actions driven by `allowedActions`, and the dialogs for return, start, hold, complete (listing the parts to be issued), and cancel.
  - Receipts grid with multi-upload and remove. Timeline and History tab. Print.
  - The approval badge and dashboard banner placeholder.
  - The vehicle profile Job orders tab.
- **Acceptance criteria:**
  - [ ] J3 (`e2e/job-order-lifecycle.spec.ts`) passes.
  - [ ] Component tests for the 409 and INSUFFICIENT_STOCK handling and the approval badge (TC-19.2).
- **Refs:** US-19 to US-23, UI flows `/job-orders/{id}`, flow 5

### M4. Drivers' phone flows
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-4.1 | Driver logins linked to driver records | fullstack | T-2.1, T-1.2 | AC-03.3 | #42 |
| T-4.2 | Checklists API: new trip context, create, list | backend | T-4.1, T-2.3, T-0.11 | US-27, US-30 | #43 |
| T-4.3 | Checklists API: end trip, corrections, issues, overdue | backend | T-4.2 | US-28 to US-30 | #44 |
| T-4.4 | Driver home and trip pages | frontend | T-4.3, T-0.13 | US-27, US-28 | #45 |
| T-4.5 | Office checklist pages and job order from checklist | frontend | T-4.3, T-3.8 | US-29, US-30 | #46 |
| T-4.6 | Car washes API | backend | T-4.1, T-0.11 | US-31, US-32 | #47 |
| T-4.7 | Car wash pages and My vehicle | frontend | T-4.6, T-4.4 | US-31, US-32, AC-06.4 | #48 |

#### T-4.1: Driver logins linked to driver records
- **What:**
  - API: the Driver role requires `driverId` (DRIVER_LINK_REQUIRED, DRIVER_ALREADY_LINKED).
  - `/auth/me` includes `driverId` and `assignedVehicleId`.
  - The user form gets the linked-driver picker and disables the approval switch for Drivers.
  - Driver-only redirect behavior is checked end to end.
- **Acceptance criteria:**
  - [ ] TC-03.3 passes.
  - [ ] J9 (`e2e/admin-driver-login.spec.ts`) passes on desktop and then Pixel 7.
- **Refs:** AC-03.3, BR-26, UI flows §4.2, flow 12

#### T-4.2: Checklists API: new trip context, create, list
- **What:**
  - Migrations for `checklists` (11 inspection columns, partial unique OPEN index, completion CHECK) and `checklist_tools`.
  - `GET /checklists/new-context`, `POST /checklists` (vehicle allowed for the driver, odometer ≥ last out, photo category, idempotency key), `GET /checklists`, `GET /checklists/{id}`.
  - Driver ownership filtering.
  - Odometer photo access registered with the files resolver.
  - Checklist readings feed `getLatestOdometer`.
- **Acceptance criteria:**
  - [ ] TC-27.1, TC-27.1a, TC-27.2 to TC-27.4, TC-30.2, TC-BR-27 (parallel creates), TC-IDEM-01 (checklists) pass.
- **Refs:** US-27, US-30, BR-26 to BR-28, `getNewChecklistContext`, `createChecklist`, `listChecklists`, `getChecklist`

#### T-4.3: Checklists API: end trip, corrections, issues, overdue
- **What:** `POST /checklists/{id}/complete` (odometer out ≥ in, photo, TRIP_DISTANCE_HIGH confirmation, distance) and `PATCH /checklists/{id}` (office corrections need a new photo for a changed reading; Drivers may edit only their own Open checklist). Also `hasIssues`, the overdue flag (over 24 h), `allowedActions`, and the flagged and overdue filters.
- **Acceptance criteria:**
  - [ ] TC-28.1 to TC-28.3, TC-29.1, TC-30.1, TC-30.3, TC-CONF-01 (TRIP_DISTANCE_HIGH) pass.
- **Refs:** US-28 to US-30, BR-28, BR-29, `completeChecklist`, `updateChecklist`

#### T-4.4: Driver home and trip pages
- **What:** `/m` home (assigned vehicle card, Start trip or End trip button, recent trips), `/m/trips`, `/m/trips/new` (the six-step form, §4.11), and `/m/trips/{id}` (view, edit while open, end trip). Mobile-first: 44 px targets, sticky buttons, keep values on network errors and retry with the same idempotency key.
- **Acceptance criteria:**
  - [ ] J2 (`e2e/driver-trip.spec.ts`) passes on Pixel 7 and iPhone 14 with axe.
  - [ ] Component tests for the inspection ToggleGroup's accessibility labels.
- **Refs:** US-27, US-28, UI flows `/m`, `/m/trips*`, §4.11, flow 6, NFR-02, NFR-11

#### T-4.5: Office checklist pages and job order from checklist
- **What:** `/checklists` (issue and overdue badges, filters), `/checklists/{id}` (inspection grid, photo viewer, edit and complete for office roles, "Create job order"), `/job-orders/new?fromChecklist=` prefill and link, and the vehicle profile Trips tab.
- **Acceptance criteria:**
  - [ ] TC-29.2 passes (API test of the link plus a component test of the prefill).
- **Refs:** US-29, US-30, UI flows `/checklists*`, flow 7

#### T-4.6: Car washes API
- **What:** Migration for `car_washes`; list (own only for Drivers), create (idempotency key; driver is self for Drivers), get, update; photo access registered with the files resolver.
- **Acceptance criteria:**
  - [ ] TC-31.1, TC-31.2, TC-32.1, TC-BR-16 (car wash), TC-IDEM-01 (car washes) pass, plus the car wash rows of the access matrix.
  - [ ] TC-BR-07a passes across every company-only module (assignments, compliance, job orders, checklists, car washes, stock issue), since this is the last of them to land.
- **Refs:** US-31, US-32, BR-30, `listCarWashes`, `createCarWash`, `getCarWash`, `updateCarWash`

#### T-4.7: Car wash pages and My vehicle
- **What:** `/m/wash` and `/m/wash/new` (camera photo), `/m/vehicle` (assigned vehicle details and compliance), office `/car-washes` and `/car-washes/{id}` with the Car wash Dialog for New and Edit (§4.12; `/car-washes/new` redirects to `/car-washes`), and the vehicle profile Car washes tab.
- **Acceptance criteria:**
  - [ ] J6 (`e2e/driver-car-wash.spec.ts`) passes on Pixel 7 and iPhone 14 with axe.
  - [ ] Component test for My vehicle (TC-06.4).
- **Refs:** US-31, US-32, AC-06.4, UI flows `/m/wash*`, `/m/vehicle`, `/car-washes*`, §4.12, flow 8

### M5. Insight
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-5.1 | Dashboard API | backend | T-4.3, T-3.6 | US-38 | #49 |
| T-5.2 | Dashboard page | frontend | T-5.1 | US-38 | #50 |
| T-5.3 | Reports API, part 1: fleet, drivers, fuel, vehicle summary | backend | T-2.5, T-1.7 | US-39 | #51 |
| T-5.4 | Reports API, part 2: maintenance, stock, trips, washes | backend | T-5.3, T-4.6, T-3.7 | US-39 | #52 |
| T-5.5 | Reports page | frontend | T-5.4 | US-39 | #53 |
| T-5.6 | Audit log API and page | fullstack | T-0.9, T-1.2 | US-40 | #54 |
| T-5.7 | Nightly vehicle status consistency check | backend | T-3.6, T-2.3 | tech design §8 | #55 |
| T-5.8 | Report preview API | backend | T-5.4 | AC-39.5, AC-39.6 | #159 |
| T-5.9 | Reports page previews and quick dates | frontend | T-5.5, T-5.8 | AC-39.5 to AC-39.7 | #160 |

#### T-5.1: Dashboard API
- **What:** `GET /dashboard` with grouped SQL: fleet by status, compliance counts and the next 10 expiries, job order counts (including awaiting my approval), flagged and overdue checklists, fuel for the range (vehicles vs containers, average price per liter, fleet km/L, top 10), low-stock parts, and recent activity. Sections the user can't read come back null.
- **Acceptance criteria:**
  - [ ] TC-38.1 to TC-38.6 pass, plus the dashboard row of the access matrix per role.
- **Refs:** US-38, `getDashboard`

#### T-5.2: Dashboard page
- **What:** `/dashboard`: stat cards that link to filtered lists, approval banner, renewals list, fuel chart (shadcn chart), low stock, and activity. Per-section loading and error states, and a date range picker.
- **Acceptance criteria:**
  - [ ] Component tests for missing sections and the approver banner (TC-38.6).
- **Refs:** US-38, UI flows `/dashboard`

#### T-5.3: Reports API, part 1: fleet, drivers, fuel, vehicle summary
- **What:** Report framework: `GET /reports/{type}`, exceljs streaming writer, filters printed at the top, masking per role, REPORT_TOO_LARGE above 50,000 rows, export audited. Report types: vehicles, compliance, drivers, assignments, fuel entries (with price per liter and km/L), vehicle summary.
- **Acceptance criteria:**
  - [ ] TC-39.1 to TC-39.3 and TC-RPT-01 pass for these types.
- **Refs:** US-39, `exportReport`

#### T-5.4: Reports API, part 2: maintenance, stock, trips, washes
- **What:** Report types: job orders (with approval status, approver, and receipt count), job orders with materials, spare parts, stock ledger, checklists, car washes. Maintenance Officer limited to these six types.
- **Acceptance criteria:**
  - [ ] TC-39.2, TC-39.4, TC-RPT-01 pass for these types.
- **Refs:** US-39, AC-39.4, `exportReport`

#### T-5.5: Reports page
- **What:** `/reports`: types filtered by role, date range, vehicle picker (required for the vehicle summary), download with progress, REPORT_TOO_LARGE message.
- **Acceptance criteria:**
  - [ ] J8 (`e2e/reports.spec.ts`) passes.
- **Refs:** US-39, UI flows `/reports`, flow 11

#### T-5.6: Audit log API and page
- **What:** `GET /audit-logs` with filters, plus `/admin/audit-log` with expandable masked before/after values.
- **Acceptance criteria:**
  - [ ] TC-40.1 to TC-40.3 and TC-40.5 pass, plus the access matrix row (Admin only).
- **Refs:** US-40, `listAuditLogs`, UI flows `/admin/audit-log`

#### T-5.7: Nightly vehicle status consistency check
- **What:** A 02:00 job that recalculates every vehicle's derived status and logs `vehicle.status_drift` for any change.
- **Acceptance criteria:**
  - [ ] TC-JOB-02 passes.
- **Refs:** tech design §4, §8

#### T-5.8: Report preview API
- **What:** Add a JSON preview route to the existing Reports module. Reuse workbook worksheet definitions, filter validation, row ordering, and access rules. Return a bounded row sample and enough metadata to indicate when a worksheet has more rows.
- **Acceptance criteria:**
  - [ ] Single- and multi-worksheet previews return the expected names, columns, and bounded samples for the selected filters. Empty results are represented correctly.
  - [ ] Verify per-report authorization, driver license masking, and the required vehicle for a vehicle summary. Existing workbook downloads and export audit entries continue to pass their regression tests.
- **Refs:** AC-39.5, AC-39.6, TC-39.1 to TC-39.4, TC-RPT-01.
- **Docs impact:** API spec, OpenAPI, and test plan via `sync-docs`.

#### T-5.9: Reports page previews and quick dates
- **What:** Add an in-page table preview with worksheet tabs for multi-sheet reports. Keep the applied filters and sample indicator visible alongside the preview and retain the Excel download. Add This month and Last month presets using Asia/Manila calendar dates, plus custom and clear-date controls.
- **Acceptance criteria:**
  - [ ] Office users can preview a report, switch worksheets, and download the full workbook with the same filters. Changing filters makes it clear when a preview needs refreshing.
  - [ ] Quick ranges, custom dates, and clearing dates agree with preview and export filters. The page covers loading, empty, error, and missing required vehicle states and keeps inputs on failure.
  - [ ] Verify the preview flow with keyboard navigation and extend J8 to cover preview and download together.
- **Refs:** AC-39.5 to AC-39.7, UI flows `/reports`, flow 11, J8.
- **Docs impact:** UI flows and test plan via `sync-docs`.

### M6. Hardening and release
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-6.1 | Cross-browser and mobile performance checks | frontend | T-5.5, T-4.7 | NFR-02, NFR-09 | #56 |
| T-6.2 | Load test with a volume dataset | infra | T-5.4, T-5.1 | NFR-01, NFR-13 | #57 |
| T-6.3 | Security and privacy review pass | backend | T-5.6 | NFR-03, NFR-04 | #58 |
| T-6.4 | Backups, restore drill, and runbooks | infra | T-0.14 | NFR-06 | #59 |
| T-6.7 | Keep the API responsive during report exports | backend | T-6.2 | NFR-01, TC-RPT-01 | #171 |
| T-6.8 | Clearer driver login linking | frontend | T-4.1 | AC-03.7, AC-03.8, AC-25.6 | #179 |
| T-6.9 | Installable driver app | frontend | T-4.7 | US-41 | #197 |
| T-6.10 | Capture time and longer idempotency replay | backend | T-4.3, T-4.6 | AC-42.3, AC-42.5, BR-39 | #198 |
| T-6.11 | Phone outbox and sending | frontend | T-6.9, T-6.10 | AC-42.2, AC-42.4, AC-43.1, AC-43.3 | #199 |
| T-6.12 | Offline driver pages and Outbox | frontend | T-6.11 | US-42, US-43, BR-36 | #200 |
| T-6.5 | Staging setup and UAT | infra | T-6.1, T-6.2, T-6.3, T-6.4, T-6.7, T-6.8, T-6.12 | test plan §8 | #60 |
| T-6.6 | Production go-live | infra | T-6.5 | tech design §10 | #61 |

#### T-6.1: Cross-browser and mobile performance checks
- **What:** Get the weekly three-browser Playwright run green. Add a throttled Pixel 7 test (Fast 3G, 4× CPU) that measures `/m/trips/new` time to interactive and the uploaded photo size. Fix what fails.
- **Acceptance criteria:**
  - [ ] All 9 journeys pass on Chromium, Firefox, and WebKit.
  - [ ] Checklist form usable in under 3 s; photos at most 1600 px and about 400 KB or less.
- **Refs:** NFR-02, NFR-09, NFR-10, test plan §5, §6

#### T-6.2: Load test with a volume dataset
- **What:** A volume seed script (300 vehicles, 100 users, 5 years of records) and a k6 scenario (run with Docker) for 50 virtual users over a mixed workload, plus report exports. Run on staging, fix slow queries with index migrations, and record the results in the test plan's run notes.
- **Acceptance criteria:**
  - [ ] p95 under 500 ms for API calls; each one-year report under 10 s.
- **Refs:** NFR-01, NFR-13, test plan §6

#### T-6.3: Security and privacy review pass
- **What:** Run `/security-review` over the codebase. Check:
  - helmet headers and HSTS on staging;
  - pino redaction (TC-LOG-01);
  - Caddy never serves the uploads volume;
  - `pnpm audit --prod` is clean;
  - masking in reports and audit entries.
- **Acceptance criteria:**
  - [ ] No high or critical findings open. TC-LOG-01 passes.
- **Refs:** NFR-03, NFR-04, security standards

#### T-6.4: Backups, restore drill, and runbooks
- **What:** Nightly `pg_dump` and an uploads archive kept 30 days, copied off-site (the target is decided by the dev here). Write `docs/runbooks/backup-restore.md` and `docs/runbooks/incidents.md`. Run the restore drill on a scratch server.
- **Acceptance criteria:**
  - [ ] Restore completed within 4 hours with data at most 24 hours old; drill notes recorded.
- **Refs:** NFR-06, tech design §9, §13 (off-site target open)

#### T-6.7: Keep the API responsive during report exports
- **What:** The T-6.2 load test found that a one-year checklists export (about 39k rows) blocks the single Node process for about 5 s, so requests waiting for a database connection hit the pool's 2 s timeout and fail with 500 (#171). `ReportsService` already writes with exceljs's streaming `WorkbookWriter`, but it loads every row first and then encodes them in one loop that never yields. Load rows in batches (keyset pages on the report's stable order) and write each batch before loading the next, so the event loop keeps serving other requests. Keep the REPORT_TOO_LARGE limit, filters, masking, row order, and the export audit as they are. Raising the pool timeout does not count as a fix.
- **Acceptance criteria:**
  - [ ] The k6 load test (`loadtest/`, `Load test` workflow) passes with no 500s while every one-year report runs, and the NFR-01 thresholds still pass.
  - [ ] Workbook contents for every report type are unchanged (TC-39.1 to TC-39.4 and TC-RPT-01 regression tests pass).
- **Refs:** NFR-01, #171, T-5.3, T-5.4, test plan §6
- **Docs impact:** test plan run notes via `sync-docs`.

#### T-6.8: Clearer driver login linking
- **What:** Admins found linking a Driver user to a driver record confusing: the picker shows every driver, a driver who already has a login fails only on save (DRIVER_ALREADY_LINKED), an empty list doesn't say why, and the name is typed twice.
  - User form, Driver role: the driver record picker comes first in the form. Drivers linked to another user show "Has login" and are disabled (the driver list already returns `linkedUserId`). An empty list says to add the driver under Drivers first.
  - New Driver user: picking the driver fills the first, middle, and last name, which stay editable.
  - Driver details: show whether the driver has a login. For Admins, a driver without one gets **Create login**, which opens the Add user Dialog with the Driver role and that driver already picked.
  - AC-03.3 and the API's DRIVER_ALREADY_LINKED check stay as they are.
- **Acceptance criteria:**
  - [ ] AC-03.7, AC-03.8, and AC-25.6 are covered by component tests, and J9 (`e2e/admin-driver-login.spec.ts`) is updated and passes on desktop and Pixel 7.
  - [ ] Fleet Officers see the login status but not **Create login**.
- **Refs:** AC-03.3, AC-03.7, AC-03.8, AC-25.6, BR-26, UI flows §4.2, flow 12. Added by CR 2026-12-08 as a follow-up to T-4.1 (#42).

#### T-6.9: Installable driver app
- **What:**
  - Replace `public/site.webmanifest` (unlinked, wrong icon paths) with Next.js `app/manifest.ts`: Ignition name, `icon-192.png` and `icon-512.png`, `start_url` `/m`, `display: standalone`.
  - A hand-written `public/sw.js`, registered from the driver layout, that caches the app shell and static assets only (no API responses or files) and versions its cache per deploy.
  - Serve `sw.js` with `Cache-Control: no-cache` and allow `worker-src 'self'` in the CSP.
  - iOS Safari: Add to Home Screen steps on the driver home when not installed.
- **Acceptance criteria:**
  - [ ] Chrome on Android offers to install, and the app opens full screen on `/m` (AC-41.1); iOS shows the install steps (AC-41.2).
  - [ ] A new deploy reaches an installed app on its next online open (AC-41.3).
  - [ ] With the network off, a previously opened `/m` loads; sign-in and office pages say signal is needed (AC-41.4).
- **Refs:** US-41, NFR-09, tech design §2, §12, ADR-0010. Added by CR 2026-12-08.

#### T-6.10: Capture time and longer idempotency replay
- **What:**
  - Checklist create, end trip, and car wash create accept an optional `capturedAt`: not in the future, at most 7 days old, otherwise 422. It sets the trip start, trip end, or wash time; the Overdue rule counts from it.
  - Idempotency keys replay for 8 days instead of 24 hours; the nightly cleanup purges by the new window.
  - Schema or migration changes, if any, need the dev's OK first.
- **Acceptance criteria:**
  - [ ] API tests: a valid `capturedAt` is stored, future and too-old values are refused, and online requests without it behave as before.
  - [ ] Replaying the same key after 25 hours returns the stored response, with no duplicate.
- **Refs:** AC-42.3, AC-42.5, BR-39, tech design §4 (idempotency), ADR-0010. Added by CR 2026-12-08.

#### T-6.11: Phone outbox and sending
- **What:**
  - One outbox module on built-in IndexedDB: entries with kind, payload, photo Blobs, `capturedAt`, `Idempotency-Key`, local id, and user id. Ask for `navigator.storage.persist()`.
  - Send first in, first out on the `online` event, on app open, and on Send now: check `GET /auth/me` (same user, fresh CSRF), upload photos with `POST /files`, then the record with `confirmWarnings`. An end trip waits for its offline start and uses its server id.
  - A 422 marks the entry Needs attention with the error code; a network error stops and retries later; a 401 pauses until sign-in.
  - Entries are sent only under their own user's session (BR-38).
- **Acceptance criteria:**
  - [ ] Unit tests for ordering, the local-to-server id mapping for end trip, Needs attention on 422, the stop on network errors, the pause on 401, and ignoring another user's entries.
  - [ ] An entry whose response was lost is saved once (AC-42.5).
- **Refs:** AC-42.2, AC-42.4, AC-42.5, AC-43.1, AC-43.3, BR-37, BR-38, tech design §7 (offline flow), ADR-0010. Added by CR 2026-12-08.

#### T-6.12: Offline driver pages and Outbox
- **What:**
  - New trip, end trip, and car wash load their context on the client and keep the last copy for offline use (assigned vehicle or available list, site areas, last odometer out).
  - Without signal, saving runs the same form checks (including the > 1,000 km confirmation) and queues the entry.
  - An Outbox page lists Waiting to send and Needs attention with the reason, with Send now, edit and resend, and discard. The driver home shows both counts.
  - Signing out with waiting entries warns with the count and keeps them.
  - A Playwright journey on Pixel 7 with `context.setOffline`: start and end a trip offline, go online, and see one Completed checklist; plus a refused entry fixed from Needs attention.
- **Acceptance criteria:**
  - [ ] AC-42.1, AC-42.6, AC-43.1, AC-43.2, and AC-43.4 are covered by component tests and the offline journey, which passes on Pixel 7 and iPhone 14 profiles.
  - [ ] Office pages and online driver flows (J2, J6) still pass.
- **Refs:** US-42, US-43, BR-36, UI flows (driver pages), ADR-0010. Added by CR 2026-12-08.

#### T-6.5: Staging setup and UAT
- **What:**
  - Provision staging: env, Brevo SMTP with `MAIL_REDIRECT_TO`, seeded test accounts.
  - Deploy the release candidate.
  - Run the UAT script (test plan §8) with the dev and one user per role, drivers on their own phones.
  - Log defects as issues and fix the blockers.
- **Acceptance criteria:**
  - [ ] UAT script passed. No open blocker or major defect. The dev signs off.
- **Refs:** test plan §8, NFR-05, NFR-11

#### T-6.6: Production go-live
- **What:**
  - Provision the production VPS, DNS on the company subdomain, and Brevo SPF/DKIM.
  - Set up Uptime Kuma monitors.
  - Deploy the release tag (`release` skill) and run the smoke tests.
  - First Admin signs in and changes password.
  - Go-live checklist (PRD risks): enter current registration and insurance periods, a first fuel odometer per vehicle, a stock count as adjustments, and user accounts.
  - Set the legacy system to read-only.
- **Acceptance criteria:**
  - [ ] Production smoke tests pass, monitors are green, and the go-live checklist is done.
- **Refs:** tech design §10, §11, PRD §9 risks, deploy runbook. The dev deploys; Claude never touches servers.

### M7. Post-1.0 onboarding

| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-7.1 | Shared controls and tutorial preferences | frontend | T-0.12 | AC-44.1, AC-44.4, AC-44.5, US-45, ADR-0013 | #223 |
| T-7.2 | Office fleet and overview tutorials | frontend | T-7.1, T-1.6, T-1.10, T-2.4, T-5.2, T-5.9 | AC-44.2, UI flows §1 and §3 | #224 |
| T-7.3 | Driver records and navigation tutorials | frontend | T-7.1, T-4.4, T-4.7, T-6.9 | AC-44.3, UI flows §1 and §3 | #225 |
| T-7.4 | Vehicle action tutorials | frontend | T-7.1, T-1.6, T-1.8 | US-45, UI flows §4.3–4.4 | #226 |
| T-7.5 | Office activity and maintenance tutorials | frontend | T-7.1, T-2.6, T-3.8, T-3.9, T-4.5, T-4.7 | AC-44.2, UI flows §3 | #227 |
| T-7.6 | Stock and contacts tutorials | frontend | T-7.1, T-3.2, T-3.4 | AC-44.2, UI flows §3 | #228 |
| T-7.7 | Administration and account tutorials | frontend | T-7.1, T-0.12, T-1.2, T-1.4, T-5.6 | AC-44.2, AC-44.6, UI flows §3 | #229 |
| T-7.8 | Driver forms and Outbox tutorials | frontend | T-7.1, T-4.4, T-4.7, T-6.12 | AC-44.3, UI flows §3 | #230 |
| T-7.9 | Compliance, driver, and assignment action tutorials | frontend | T-7.1, T-1.10, T-2.4, T-6.8 | US-45, UI flows §4.6–4.8 | #231 |
| T-7.10 | Job order action tutorials | frontend | T-7.1, T-3.9, T-4.5 | US-45, UI flows §3, §4.10, §5 | #232 |
| T-7.11 | Fuel and office activity action tutorials | frontend | T-7.1, T-2.6, T-4.5, T-4.7 | US-45, UI flows §4.9, §4.11–4.12 | #233 |
| T-7.12 | Stock, contacts, and report action tutorials | frontend | T-7.1, T-3.2, T-3.4, T-5.9 | US-45, UI flows §3, §4.13–4.15 | #234 |
| T-7.13 | Administration and account action tutorials | frontend | T-7.1, T-1.2, T-1.4, T-5.6 | US-45, UI flows §3, §4.1–4.2 | #235 |
| T-7.14 | Driver form, install, and Outbox action tutorials | frontend | T-7.1, T-4.4, T-4.7, T-6.12 | US-45, UI flows §3, §4.11–4.12 | #236 |

#### T-7.1: Shared controls and tutorial preferences
- **What:** Build shared shadcn/Radix cues, first-use state, in-context replay, blur, and CSS motion. Support existing forms, confirmations, and immediate actions through the same registration scheme.
- **Acceptance criteria:**
  - [ ] First visit, revisit, and replay behave independently for each account and tutorial in the browser or installed app. Page and action IDs are distinct.
  - [ ] The current target and instruction stay sharp. Opening, switching tips, and closing use subtle motion. Reduced motion presents the same states with no animation.
  - [ ] Keyboard controls allow progression and dismissal, preserve usable focus, and handle unavailable targets and browser storage failures.
  - [ ] Test that opening, closing, and replaying an action tutorial preserve input and leave action execution to the user's explicit choice. Cover an immediate action, a form, and a confirmation.
- **Refs:** AC-44.1, AC-44.4, AC-44.5, US-45, ADR-0013.

#### T-7.2: Office fleet and overview tutorials
- **What:** Cover Dashboard, Expiring, Vehicles, Vehicle profile, Compliance, Drivers, Driver detail, Assignments, and Reports.
- **Acceptance criteria:**
  - [ ] Verify independent first visits and replay on the supported pages. Cover desktop sidebar and narrow-screen navigation, and skip controls unavailable to the signed-in role.
- **Refs:** AC-44.2, UI flows §1 and §3.

#### T-7.3: Driver records and navigation tutorials
- **What:** Cover Home, Trips, Trip detail, Wash, and My vehicle. Use the available Start trip or End trip control on Home.
- **Acceptance criteria:**
  - [ ] Verify both Home states, all five page tutorials, phone touch and keyboard behavior, independent first visits, and replay in the browser and installed-app context.
- **Refs:** AC-44.3, UI flows §1 and §3.

#### T-7.4: Vehicle action tutorials
- **What:** Add first-use tutorials for New vehicle, Edit vehicle, and setting or clearing manual status. New vehicle establishes the shared form example.
- **Acceptance criteria:**
  - [ ] The first authorized opening starts the form tutorial independently of the Vehicles page. Later openings offer manual replay.
  - [ ] Back, Next, dismissal, and completion preserve entered values and leave the dialog open. Only the normal form submit saves a vehicle.
  - [ ] Edit and status changes use separate action tutorials and leave the existing form and confirmation controls in charge.
- **Refs:** US-45, UI flows §4.3.

#### T-7.5: Office activity and maintenance tutorials
- **What:** Cover Fuel and Fuel entry detail, the four Job order pages, Checklists and Checklist detail, and Car washes and Car wash detail.
- **Acceptance criteria:**
  - [ ] Verify each page has its own tour, detail tours share their page-type ID across records, and create or edit cues appear only where permitted.
- **Refs:** AC-44.2, UI flows §3.

#### T-7.6: Stock and contacts tutorials
- **What:** Cover Spare parts, Spare part detail and ledger, Vendors, and Mechanics.
- **Acceptance criteria:**
  - [ ] Verify guidance remains usable on empty lists and respects read-only access to stock and contact records.
- **Refs:** AC-44.2, UI flows §3.

#### T-7.7: Administration and account tutorials
- **What:** Cover Users, User detail, Lookups, Settings, Audit log, Profile, and Change password.
- **Acceptance criteria:**
  - [ ] Verify admin guidance uses the current permissions. Verify Profile and Change password can be toured and dismissed, including during a required password change.
- **Refs:** AC-44.2, AC-44.6, UI flows §3.

#### T-7.8: Driver forms and Outbox tutorials
- **What:** Cover New trip, Edit trip, End trip, New wash, and Outbox. Share New wash history between the page and sheet presentations.
- **Acceptance criteria:**
  - [ ] Verify separate first visits for the trip forms and Outbox. Verify tutorial steps preserve entered form values and work with the controls available in cached driver pages.
- **Refs:** AC-44.3, UI flows §3.

#### T-7.9 to T-7.14: Remaining action workflows
- **What:** Use the [action coverage inventory](superpowers/specs/2026-12-15-guided-tour-design.md#action-coverage) and the actual UI entry points for the assigned area. Register each permitted workflow and reuse the tutorial ID from equivalent controls.
- **Acceptance criteria:**
  - [ ] Each signed-in workflow in the assigned area has first-use guidance and in-context replay. Permissions still decide which users can start it.
  - [ ] Cover first use, repeat use, replay, cancellation, and retained form values where applicable. For immediate, destructive, or audited actions, verify that guidance advances the workflow only through explicit user input and its original controls.
- **Refs:** US-45 and the UI flows sections listed in the task table.

### M8. Post-1.0 changes

| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-8.1 | Editable job order numbers | backend, frontend | T-3.5, T-3.6, T-3.9, T-7.10 | AC-17.1, AC-17.4 to AC-17.6, BR-19, BR-21 | #254 |
| T-8.2 | Separate OR and CR registration documents | backend, frontend | T-1.7, T-1.8, T-1.12, T-7.4, T-7.9 | AC-09.1, AC-09.5, AC-11.1, AC-12.5 | #255 |
| T-8.3 | Checklist picker includes vehicles under repair or maintenance | backend | T-4.2 | AC-27.1a | #270 |
| T-8.4 | Top load compliance API, status, and reminders | backend | T-1.7, T-1.9, T-5.1, T-8.2 | US-46, BR-08, BR-11, BR-12, BR-40 | #292 |
| T-8.5 | Top load compliance pages and tutorials | frontend | T-8.4, T-1.8, T-1.10, T-5.2, T-7.4, T-7.9 | US-46, AC-06.1, AC-12.1 | #293 |
| T-8.6 | Driver license renewals API | backend | T-2.1, T-1.9, T-5.1 | US-47, AC-25.1, AC-25.4, BR-41 | #298 |
| T-8.7 | License history on the driver record | frontend | T-8.6, T-2.2, T-7.3 | US-47, AC-25.4 | #299 |
| T-8.8 | Enhanced job order printout | backend | T-3.7 | AC-23.1 to AC-23.6 | #332 |
| T-8.9 | Odometer corrections no longer need a new photo | backend, frontend | T-4.3, T-4.4, T-4.5 | US-30, AC-30.1, BR-28 | #338 |
| T-8.10 | Refuse trips over 10,000 km | backend, frontend | T-4.3, T-4.4, T-4.5, T-6.12, T-8.9 | US-28, US-30, AC-28.3, AC-28.4, AC-30.1, AC-42.1, BR-42 | #359 |

#### T-8.1: Editable job order numbers
- **What:**
  - Create accepts an optional sequence; blank keeps the automatic next number. The year always comes from the date requested.
  - A **Change JO number** action for users who can edit job orders, on every status including Completed and Cancelled. It changes only the number, never the status or approval, and is audited with the old and new number. No schema change: the audit log carries the history.
  - The per-year counter rises to at least any hand-entered sequence in the same transaction, so automatic numbers continue after the highest one (AC-17.6).
  - A duplicate within the year returns 409 `CONFLICT` with a `number` field detail, shown on the field.
  - The New job order form gets an optional JO number field. The detail page gets the action's Dialog, and the job order action tutorials (T-7.10) cover it.
- **Acceptance criteria:**
  - [ ] API tests: create with and without a sequence, duplicate on create and on change, change on Completed and Cancelled job orders, status and approval unchanged, the audit entry, 403 for roles that can't edit job orders, and the next automatic number after a hand-entered one.
  - [ ] TC-17.1, TC-BR-19, and TC-NUM-01 still pass, updated for the new rule.
  - [ ] Component tests for the optional form field, the Change JO number Dialog, and the duplicate message.
- **Refs:** AC-17.1, AC-17.4 to AC-17.6, BR-19, BR-21, `createJobOrder`, US-45.

#### T-8.2: Separate OR and CR registration documents
- **What:**
  - Registration periods hold two required documents, the OR and the CR, in place of the single document. Insurance periods keep one. The period's dates, number, and compliance rules don't change.
  - Schema change (needs the dev's OK in the task plan): a second document reference on the period. Existing registration periods keep their file as the OR, with the CR empty until the period is next edited.
  - The period create and edit forms, including the New vehicle form's initial periods, take the two uploads for registration. Each document keeps the existing file checks and access rules (ADR-0004).
  - The Compliance tab shows separate labeled View and Download actions for the OR and the CR. The vehicle and compliance tutorials (T-7.4, T-7.9) follow the new fields.
- **Acceptance criteria:**
  - [ ] API tests: registration create and edit refuse a missing OR or CR, insurance still takes one document, a replaced document stays in the history, each file is served only through the existing access check, and existing single-document periods read back with the file as the OR.
  - [ ] TC-09.x and TC-12.x still pass, updated for the two documents.
  - [ ] Component tests for the two upload fields and the separate View and Download actions.
- **Refs:** AC-09.1, AC-09.4, AC-09.5, AC-11.1, AC-12.2 to AC-12.5, ADR-0004, US-45.

#### T-8.3: Checklist picker includes vehicles under repair or maintenance
- **What:**
  - The trip vehicle rule (`tripEligibleWhere` in the vehicles service) stops excluding Under repair and Under maintenance. It still excludes Personal, Disposed, and Out of service vehicles. The same rule drives both the `GET /checklists/new-context` choices and the check on create, so they stay in step.
  - Office roles filing a checklist get the same wider list. Drivers with an assigned vehicle are unchanged (AC-27.1).
  - The phone's saved vehicle list for offline filing (AC-42.6) picks up the change on its next online refresh. No frontend change is expected.
  - No schema or API shape change. The car wash picker already lists these vehicles (AC-31.1).
- **Acceptance criteria:**
  - [ ] API tests: a Driver with no assignment sees and can file for an Under repair and an Under maintenance vehicle; Disposed and Out of service vehicles are still missing from the list and refused with `VEHICLE_NOT_ALLOWED_FOR_DRIVER`.
  - [ ] TC-27.1a still passes, updated for the new rule.
- **Refs:** AC-27.1a, AC-27.1, AC-42.6, `GET /checklists/new-context`.

#### T-8.4: Top load compliance API, status, and reminders
- **What:**
  - Add Top load as a third compliance type. Schema change (needs the dev's OK in the task plan): a `TOP_LOAD` value on `ComplianceType`. A top load period takes one document, like insurance. The date, overlap, void, renewal, and document rules don't change.
  - Top load applies only when the vehicle's `hasTopLoad` is on (BR-40). Otherwise its status is Not applicable and it's left out of the overall status, and creating a top load period is refused. Turning the flag off keeps the periods. They stop counting until it's turned back on.
  - The overall status (BR-08) counts every applicable type, so every consumer of the compliance service picks it up: vehicle responses and the list filter, the compliance board and its type filter, "My vehicle", the dashboard counts and renewals, the Expiring list and header count, the daily digest, and the report columns that show compliance.
- **Acceptance criteria:**
  - [ ] Unit tests for the status rules: a vehicle with a top load needs all three types Active to be Compliant, and a vehicle without one ignores top load, including a flag turned off over existing periods.
  - [ ] API tests: top load create, edit, and void, with one document; create refused when `hasTopLoad` is off; the board's type filter; Expiring and digest entries for top load; and the existing access rules on each route and document.
  - [ ] TC-09.x, TC-12.x, TC-13.x, and the BR-08 cases still pass, updated for the third type.
- **Refs:** US-46, AC-46.1 to AC-46.4, BR-08, BR-10 to BR-12, BR-40, ADR-0004.

#### T-8.5: Top load compliance pages and tutorials
- **What:**
  - The vehicle profile's Compliance tab gets a Top load section for vehicles with a top load: its periods, Add, Edit, Void, and View and Download for its document. It shows Not applicable otherwise.
  - The compliance board shows a Top load column and filter, and the vehicle profile header, "My vehicle", the dashboard, and the Expiring page show top load where it applies.
  - The New vehicle form's initial periods offer a top load period when **Has top load** is on. The vehicle and compliance tutorials (T-7.4, T-7.9) follow the new section.
- **Acceptance criteria:**
  - [ ] Component tests for the Top load section, Not applicable, and the board column and filter.
  - [ ] The compliance Playwright journey (J5) still passes, extended with a top load period.
- **Refs:** US-46, AC-06.1, AC-06.4, AC-12.1 to AC-12.4, AC-38.2, US-45.

#### T-8.6: Driver license renewals API
- **What:**
  - Schema change and data migration (needs the dev's OK in the task plan): a license entry per driver with an expiry date, front and back images, and void fields. Each existing driver's expiry date and images become their first entry. License number, type, and issue date stay on the driver.
  - Add, edit, and void license entries for Admins and Fleet Officers. A renewal's expiry must be after the current license's expiry, and voiding the only non-voided entry is refused. Images keep the existing file checks and access rules (ADR-0004).
  - The current license (BR-41) replaces the driver's own expiry and images everywhere they're read: license status, the driver list, reminders and the daily digest, the Expiring page, the dashboard, the assignment warning (AC-26.5), and reports. Creating a driver still takes the expiry and images and saves them as the first entry.
- **Acceptance criteria:**
  - [ ] Unit tests for choosing the current license, including voided entries and early renewals.
  - [ ] API tests: add a renewal, refuse an expiry that isn't later, edit with a replaced image kept, void with a reason, refuse voiding the last entry, 403 for every other role, and images served only through the existing access check.
  - [ ] The migration test: an existing driver reads back with one entry holding their expiry and images.
  - [ ] TC-25.x, TC-13.x, and TC-26.5 still pass, reading the current license.
- **Refs:** US-47, AC-25.1, AC-25.3, AC-25.4, AC-26.5, BR-12, BR-41, ADR-0004.

#### T-8.7: License history on the driver record
- **What:**
  - The driver record gets a License history section: each entry's expiry, front and back preview and download, who added it and when, and Voided entries marked. Add renewed license, Edit, and Void open Dialogs.
  - The driver edit form keeps license number, type, and issue date, and drops the expiry date and images, which now change through the License history.
  - The driver tutorials (T-7.3) cover the new section and its actions.
- **Acceptance criteria:**
  - [ ] Component tests for the License history list, the Add renewed license Dialog with the later-expiry error, and Void.
  - [ ] The driver Playwright journey still passes, extended with adding a renewal.
- **Refs:** US-47, AC-25.4, AC-47.5, US-45.

#### T-8.8: Enhanced job order printout
- **What:**
  - Rework `renderJobOrderPdf` (pdfmake) into an A4 form with titled sections and a status stamp. No schema change, and `GET /job-orders/{id}/pdf` keeps its path, access rules, and response type. The Print button is unchanged.
  - First-page header: the company logo, company name and address, "Job order", the JO number, and a QR code (pdfmake's built-in `qr`) for `APP_ORIGIN` + `/job-orders/{id}`. Later pages repeat the name, title, and number. The logo and text are fixed in the backend (PRD open question for the actual values); the pdfmake local-file policy is widened only to the bundled logo.
  - Footer on every page: "Page X of Y", the print date and time in Asia/Manila, and the printing user's name.
  - Multiple pages instead of truncation: drop the 21-row limit, the text cut-offs, and the overflow note. The materials table repeats its header row, shows a subtotal where it breaks, and follows the job order form's fields: line number (`lineNo`), part code from the linked spare part (a dash when none), material, remarks in their own column, quantity, unit, unit price, and amount.
  - Cost summary with the total in words (pesos and centavos, from the Decimal, never a float), vehicle details, and the return note, hold reason, and cancel reason when present.
  - Signature block: Requested by, Approved by, Completed by, Noted by, and Received by, each with a date line. Recorded users show their name and role. Received by shows the job order's driver.
  - Receipts after the form (ADR-0014): add `pdf-lib` (needs the dev's OK in the task plan). Read each receipt through the file storage service in upload order; normalize JPG and PNG with `sharp` (EXIF orientation, downsizing) and scale them to fit a page; copy every page of PDF receipts. Stamp receipt pages with the header, "Receipt N of M" with file name, uploader, and upload date, and the shared page footer. An unreadable receipt prints a placeholder page.
- **Acceptance criteria:**
  - [ ] Unit tests for the amount in words, including centavos, zero, and amounts in the millions.
  - [ ] API tests: the PDF is valid A4 with the header, QR, footer, new sections, and the five signature labels; a job order with 60 materials and long text runs to more pages with every line present and full totals; JPG, PNG, and PDF receipts append in upload order with a correct total page count; an encrypted PDF receipt yields a placeholder page; a cancelled job order shows its cancel reason.
  - [ ] TC-PDF-01 and TC-23.1 still pass, updated for the new rules.
  - [ ] Manual print check of a short and a long job order with receipts on A4, with screenshots in the PR.
- **Refs:** US-23, AC-23.1 to AC-23.6, ADR-0004, ADR-0014, `getJobOrderPdf`, T-3.7.

#### T-8.9: Odometer corrections no longer need a new photo
- **What:**
  - `PATCH /checklists/{id}` accepts a changed odometer in or out without a new photo and keeps the existing one. A new photo id, when sent, replaces it after the existing file checks. `PHOTO_REQUIRED_FOR_READING` is dropped. No schema change.
  - The checklist and trip edit forms stop requiring a new photo for a changed reading; the hints, the edit dialog note, and the tutorial text say so.
  - New checklists, end trip, and offline filing are unchanged and still need their photo.
- **Acceptance criteria:**
  - [ ] API tests: changing odometer in or out without a photo saves, keeps the existing photo, and is audited; a changed reading with a new photo replaces it; the other odometer rules (out not below in, earlier trips) still apply.
  - [ ] Component test: the edit form saves a changed reading without a new photo.
  - [ ] TC-30.1 passes, updated for the new rule.
- **Refs:** US-30, AC-30.1, BR-28, `updateChecklist`, T-4.3.

#### T-8.10: Refuse trips over 10,000 km
- **What:**
  - Completing a checklist, and correcting a reading on a Completed one, return 422 `TRIP_DISTANCE_TOO_HIGH` on `odometerOut` when the distance is over 10,000 km. `confirmWarnings` doesn't get past it. No schema change.
  - Over 1,000 km, up to 10,000 km, keeps the `TRIP_DISTANCE_HIGH` confirmation.
  - End trip and Edit checklist show the error on the odometer out, telling the user to check both readings, because a wrong odometer in can cause it too. End trip checks it on the phone before queuing a trip offline.
  - Editing other fields of an existing trip over the limit still saves, because only changed readings are checked.
  - Start after #356 is merged; both change the same forms.
- **Acceptance criteria:**
  - [ ] API tests: exactly 10,000.0 km asks for confirmation and saves once confirmed; 10,000.1 km is refused with and without `confirmWarnings`, both on completing a trip and on correcting either reading.
  - [ ] API test: a saved trip over the limit can be corrected to a valid reading, and its other fields can be edited.
  - [ ] Component tests: End trip and Edit checklist show the error with no confirm option and keep what was typed; an offline end trip over the limit isn't queued.
  - [ ] TC-28.3, TC-30.1, and TC-42.1 are updated, and a new test case covers AC-28.4.
- **Refs:** US-28, US-30, AC-28.3, AC-28.4, AC-30.1, AC-42.1, BR-29, BR-42, `completeChecklist`, `updateChecklist`.

## 4. Definition of done (every task)
- Code follows the team standards. Typecheck, lint, tests, and build pass.
- New logic has tests, including the test plan cases listed in its Refs. Affected Playwright specs pass.
- Permissions declared on every new route, with access tests for each role.
- Docs updated if behavior or contracts changed (`sync-docs` check mode before the PR; change note in `docs/changes/`).
- Schema changes, packages, Compose, CI, and `.env.example` edits approved by the dev first.
- Frontend work follows `DESIGN.md` and builds from its shared pieces (shadcn components, `DataTable` and its toolbar, `FormField`, Dialog anatomy, `DetailCard`, `StatusBadge`), from T-1.11 on.
- PR reviewed and squash-merged into `development`.

## 5. Critical path
```mermaid
flowchart LR
  t01["T-0.1 Branches"] --> t02["T-0.2 Backend scaffold"] --> t03["T-0.3 Prisma and DB"] --> t07["T-0.7 CASL"] --> t08["T-0.8 Auth"]
  t08 --> t10["T-0.10 Scheduler"] --> t11["T-0.11 Files"]
  t03 --> t09["T-0.9 Audit"] --> t13a["T-1.3 Lookups API"] --> t15["T-1.5 Vehicles API"] --> t17["T-1.7 Compliance API"]
  t11 --> t17
  t17 --> t19["T-1.9 Reminders"] --> t21["T-2.1 Drivers API"] --> t23["T-2.3 Assignments API"]
  t21 --> t25["T-2.5 Fuel API"] --> t33["T-3.3 Stock API"] --> t35["T-3.5 Job orders API"]
  t23 --> t35
  t35 --> t36["T-3.6 Lifecycle"] --> t37["T-3.7 Receipts and PDF"]
  t21 --> t41["T-4.1 Driver logins"] --> t42["T-4.2 Checklists API"] --> t43["T-4.3 End trip"]
  t43 --> t51["T-5.1 Dashboard API"]
  t36 --> t51
  t37 --> t54["T-5.4 Reports part 2"]
  t51 --> t62["T-6.2 Load test"]
  t54 --> t62
  t62 --> t67["T-6.7 Export responsiveness"] --> t65["T-6.5 UAT"] --> t66["T-6.6 Go-live"]
```
The backend chain from T-0.2 to T-3.6 is the longest path. With more than one developer, the frontend tasks of each milestone (and M3's vendors and parts work, which only needs T-2.5) run alongside it.

## 6. Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Team size changes between one and three | Milestones slip unevenly | Tasks are small and ordered for one person; dependencies mark what can run in parallel when others join |
| Cross-cutting services (status recalculation, latest odometer, file resolvers) touched by many tasks | Merge conflicts and regressions | Each lands with its interface in its first task (T-1.5, T-0.11), and later tasks only register into it; the access and status unit tests catch regressions |
| Concurrency rules (numbering, stock, open checklist, assignments) are easy to get subtly wrong | Duplicates or negative stock in production | Database constraints plus parallel API tests in the owning tasks (TC-NUM-01, TC-BR-24, TC-BR-27, TC-BR-31) |
| Phone camera and upload behavior differs across real devices | Driver flows fail in the field | Mobile Playwright profiles from M4, and real-device checks in UAT |
| Empty data at go-live (fresh start) | Dashboards and km/L thin at first | Go-live checklist in T-6.6 |
| Idempotency storage wasn't in the approved data model | Docs drift | Added in T-2.5 with its Docs impact applied through `sync-docs` |

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-26 | First draft |
| 0.2 | 2026-11-26 | Align T-0.4 with the approved monochrome theme in UI flows §6. |
| 0.3 | 2026-11-27 | Record the Windows development workflow and the Milestone 0 monitoring and branch-protection waivers. |
| 0.4 | 2026-11-30 | Sprint planning: add T-0.15 (#88, Prisma reads `.env.local`) and T-1.11 (#87, design system and Users redesign), both done; frontend tasks follow `DESIGN.md`. |
| 0.6 | 2026-11-30 | T-2.2, T-2.6, T-3.4, and T-4.7 build their office create and edit forms as Dialogs (UI flows 0.4, `DESIGN.md` Dialogs); the `/new` and `/edit` routes redirect. |
| 0.5 | 2026-11-30 | Sprint planning: M1's exit covers the criteria M1's tasks own; the parts of US-03, US-06, US-07, and US-13 scheduled in later tasks count there. |
| 0.7 | 2026-12-05 | Add M1 task T-1.12 for in-system compliance document previews and separate downloads under PRD v0.2. |
| 0.8 | 2026-12-05 | Add M5 tasks T-5.8 and T-5.9 for report previews and quick date ranges under PRD v0.3. |
| 0.9 | 2026-12-08 | Sprint planning: add M6 task T-6.7 (#171) so report exports stop blocking the API under load; T-6.5 depends on it. |
| 0.10 | 2026-12-08 | Add M6 task T-6.8 for clearer driver login linking under PRD v0.4; T-6.5 depends on it. |
| 0.11 | 2026-12-08 | Add M6 tasks T-6.9 to T-6.12 for the installable, offline driver app under PRD v1.0 and tech design v0.5; T-6.5 depends on T-6.12. |
| 0.12 | 2026-12-15 | Add M7 and T-7.1 to T-7.4 for the page and New vehicle tutorials in PRD v1.2. Approved by the dev on 2026-12-15. |
| 0.13 | 2026-12-15 | Expand M7 to all signed-in page types under PRD v2.0. Update T-7.2 and T-7.3, and add T-7.5 to T-7.8. Approved by the dev on 2026-12-15. |
| 0.14 | 2026-12-15 | Expand the first version to all signed-in action workflows under PRD v3.0. Update T-7.1 and T-7.4 and add T-7.9 to T-7.14. Approved by the dev on 2026-12-15. |
| 0.15 | 2026-12-17 | Add M8 and T-8.1 for editable job order numbers under PRD v3.1. Approved by the dev on 2026-12-17. |
| 0.15 | 2026-12-17 | Add T-8.2 for separate OR and CR registration documents under PRD v3.1. Approved by the dev on 2026-12-17. |
| 0.16 | 2026-12-17 | Add T-8.3 so the checklist vehicle picker includes vehicles under repair or maintenance, under PRD v3.3. Approved by the dev on 2026-12-17. |
| 0.17 | 2026-12-22 | Add T-8.4 and T-8.5 for top load compliance under PRD v3.4. Approved by the dev on 2026-12-22. |
| 0.18 | 2026-12-22 | Add T-8.6 and T-8.7 for driver license renewals under PRD v3.5. Approved by the dev on 2026-12-22. |
| 0.19 | 2026-12-23 | Add T-8.8 for the enhanced job order printout under PRD v3.6. Approved by the dev on 2026-12-23. |
| 0.20 | 2026-12-27 | Add T-8.9 (#338) so odometer corrections no longer need a new photo, under PRD v3.8. Approved by the dev on 2026-12-23. |
| 0.21 | 2026-12-27 | Add T-8.10 to refuse trips over 10,000 km, under PRD v3.9. Approved by the dev on 2026-12-27. |
