# Ignition (Vehicle Management System)

Ignition rebuilds the company's fleet system in Oriental Mindoro. The fleet office keeps registration and insurance current and records fuel; the motorpool runs repairs and maintenance through approved job orders; drivers file trip checklists and car washes from their phones. The vehicle is the core record: its profile brings together compliance, driver, fuel, job orders, trips, washes, and parts.

Team standards are in `.claude/rules/`: the core rules plus this project's stack packs. Project docs are in `docs/` (index: `docs/README.md`). Before working on a task, read its entry in `docs/build-plan.md` and the docs it references.

## Stack
- Backend: NestJS 12 (ESM) with Prisma 7 and PostgreSQL. Pack: `.claude/rules/nestjs.md` (Ready).
- Frontend: Next.js App Router with Tailwind and shadcn/ui. Pack: `.claude/rules/nextjs.md` (Ready).

## Repo map
- `backend/`: the API. Base path `/api/v1`.
- `frontend/`: the web app. Office pages under `(office)`, driver phone pages under `/m`.
- `docs/`: PRD, tech design, data model, API spec, UI flows, test plan, build plan, ADRs, runbooks, client inputs.
- `deploy/` (from T-0.5): Caddyfile and server Compose files.
- `loadtest/`: k6 load test for NFR-01 (`loadtest/README.md`); its volume seed is `backend/prisma/seed-volume.ts`.

## Where to look
| Need | Read |
|---|---|
| Requirements and acceptance criteria | `docs/prd.md` |
| Architecture, auth, integrations | `docs/tech-design.md`, `docs/adr/` |
| Database schema | `backend/prisma/schema.prisma` (design: `docs/data-model.md`) |
| API contract | `docs/api/openapi.yaml` (readable: `docs/api/api-spec.md`) |
| Pages, forms, flows | `docs/ui-flows.md` |
| What to test | `docs/test-plan.md` |
| Tasks and their order | `docs/build-plan.md` |
| Client requests and decisions | `docs/README.md` (Change requests), `docs/inputs/` |
| Legacy system behavior | `docs/inputs/2026-11-24-legacy-system-reference.md` (reference only, not the spec) |

## Commands
- From the repo root: `pnpm install --frozen-lockfile`, `pnpm dev`, `pnpm check`, and `pnpm build`. Both apps use the root `.env` for local development.
- Backend (`cd backend`): dev `pnpm run start:dev` · unit `pnpm exec vitest run` · API tests `pnpm run test:e2e` · lint `pnpm run lint` · typecheck `pnpm exec tsc --noEmit` · build `pnpm run build`
- Frontend (`cd frontend`): dev `pnpm run dev` · unit `pnpm exec vitest run` · E2E `pnpm exec playwright test` · lint `pnpm run lint` · typecheck `pnpm exec tsc --noEmit` · build `pnpm run build`
- Local services: `docker compose -f docker-compose.dev.yml up -d` (PostgreSQL, Mailpit). API tests use `docker-compose.test.yml`.
- Keep these in sync with the package.json scripts once the apps exist.

## Project specifics
- **Auth:** username and password (argon2id); server-side sessions in the HttpOnly `ignition_session` cookie, stored in PostgreSQL and reloaded every request; CSRF token from `GET /auth/me` in `X-CSRF-Token`; office sessions 12 h idle / 7 days max, Drivers 7 days. See ADR-0002.
- **Permissions:** CASL rules in code, `backend/src/authz/role-permissions.ts` (ADR-0003). Roles:
  - Admin: users, lookups, settings, audit log, everything.
  - Fleet Officer: vehicles, registration and insurance, drivers, assignments, fuel, reports.
  - Maintenance Officer: job orders, spare parts and stock, vendors, mechanics, all checklists and car washes.
  - Viewer: read-only, reports.
  - Driver: own checklists and car washes, own assigned vehicle (phone pages under `/m`).
  - `canApproveJobOrders` (any non-Driver): approve, return, and read job orders and receipts; never one's own submission.
- **Key rules to keep in one place:** vehicle `derivedStatus` changes only through `VehiclesService.recalculateStatus(vehicleId, tx)` in the same transaction; compliance status is computed (BR-08), never stored; stock changes only through stock movements (BR-31); job order status changes only through the transition table with conditional updates.
- **Uploads:** two steps: `POST /files` (category) returns an id, records reference it. Private Docker volume, served only via `GET /files/{id}` after a CASL check on the owning record (ADR-0004).
- **Warnings and retries:** soft rules return 422 `CONFIRMATION_REQUIRED`, resent with `confirmWarnings`. Fuel, checklist, car wash, and stock creates, plus end trip, accept `Idempotency-Key` (replayed for 8 days).
- **Integrations:** email only: nodemailer over SMTP behind the `MailSender` interface in `backend/src/modules/mail/` (ADR-0005); Brevo on staging and production, Mailpit locally. Daily expiry digest via `@nestjs/schedule` with the `job_runs` log (ADR-0006).
- **Money and dates:** PHP only, `Decimal(18,2)`, sent as `{ amount, currency }`. "Today" means the Asia/Manila date; store UTC.
- **Environments:** `development` → `dev.ignition.{company-domain}` · `staging` → `staging.ignition.{company-domain}` · `main` → `ignition.{company-domain}` (domain to fill in at deployment).
- **Env vars (names only):** `NODE_ENV`, `PORT`, `DATABASE_URL`, `APP_ORIGIN`, `SESSION_COOKIE_NAME`, `SESSION_IDLE_HOURS`, `SESSION_MAX_DAYS`, `UPLOADS_DIR`, `MAIL_TRANSPORT`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `MAIL_FROM`, `MAIL_REDIRECT_TO`, `TZ_DISPLAY`, `LOG_LEVEL`, `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DOMAIN`.

## Domain glossary
- **Company / Personal vehicle:** fleet vehicle vs staff-owned vehicle the company fuels (fuel only).
- **Compliance period:** a registration or insurance coverage period with its document; voided, never deleted.
- **Compliance:** Compliant only when both registration and insurance are Active (BR-08); reminder window 30 days by default.
- **Fuel entry:** one fuel purchase charged to a vehicle or a container (e.g. generator tank).
- **Job order (JO):** repair or maintenance request, `JO-YYYY-NNNN`, lifecycle Draft → For approval → Approved → In progress ⇄ On hold → Completed, or Cancelled.
- **Checklist / trip:** pre-trip inspection with odometer in, completed with odometer out; one open per vehicle.
- **Assignment:** a period when a driver is a vehicle's current driver; one current per driver and per vehicle.
- **Stock ledger:** received, issued, returned, adjusted movements; current stock is their sum.
- **Lookup values:** Admin-managed lists (departments, site areas, containers, vehicle companies, partners, vehicle categories, fuel stations) in one table.

## Known gotchas
- None yet. Add one line whenever Claude repeats a mistake.
