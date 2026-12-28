# Technical design: Ignition (Vehicle Management System)

> Status: Approved · Version 0.15 · Updated 2026-12-28 · Owner: nodexmon · Based on PRD v3.1

## 1. Summary
Ignition is a NestJS REST API and a Next.js web app. Both run in Docker Compose on one cloud VPS behind Caddy, which terminates TLS. PostgreSQL holds the application records. Uploaded files use private storage and the API checks permissions before serving them. Users sign in with a username and password. A random session token in an HttpOnly cookie points to a session row in PostgreSQL, and the user is reloaded on every request, so deactivation and role changes apply at once (AC-01.4). Permissions are CASL rules defined in code per role, plus the per-user approval permission. Everything runs in process: no Redis and no queue. That covers the daily reminder job (in-process scheduler with a run log), email (nodemailer behind a swappable sender interface), Excel exports (exceljs, streamed), and the job order PDF (pdfmake). The scale is under 100 vehicles and 50 users, and the design leaves headroom to the PRD's 300 vehicles and 100 users (NFR-13).

## 2. Architecture
```mermaid
flowchart LR
  office[Office browser] --> proxy[Caddy: TLS, HSTS]
  phone[Driver phone browser] --> proxy
  proxy -->|"/"| web[Next.js frontend]
  proxy -->|"/api"| api[NestJS API]
  web -->|server-side calls, internal URL| api
  api --> db[(PostgreSQL)]
  api --> files[(Private upload storage)]
  api -->|SMTP| mail[Email provider]
  backup[Nightly backup job] --> db
  backup --> files
  backup -->|off-server copy| offsite[(Off-site storage)]
```

- **Caddy:** the only public service. It handles automatic HTTPS and HSTS and routes `/api` and `/api/*` to the API. It routes everything else to the frontend. The API sets `X-Request-Id` on responses. Browser and API share one origin, so the session cookie is first-party and CORS isn't needed in production.
- **Next.js frontend:** server-rendered pages for the office (desktop-first) and driver pages for phones (mobile-first). Server Components load initial data through the internal API URL, forwarding the session cookie. Client components use TanStack Query for interactive data and all changes. It has no business logic and no secrets. The driver pages under `/m` are an installable PWA (F15, ADR-0010): a web manifest and a small service worker cache the app shell, and the phone forms load their context on the client so they work offline. Entries filed without signal wait in an IndexedDB outbox. (Changed by CR 2026-12-08.)
- **NestJS API:** all business rules, validation, permissions, audit, file access, exports, PDFs, email, and the scheduled reminder job.
- **PostgreSQL:** all records, sessions, the audit log, counters for generated numbers, and the job run log.
- **Upload storage:** license images, registration and insurance documents, receipts, odometer and car wash photos. The API uses either the local filesystem or a private MinIO bucket. Both use the existing storage keys and serve files only through the API. See [ADR-0011](adr/0011-minio-upload-storage.md).

## 3. Stack
- Core (every project): TypeScript · pnpm · PostgreSQL + Prisma · REST · Zod · CASL · Tailwind · Vitest · Playwright · Docker Compose on Ubuntu.
- Backend: NestJS 12 (ESM) · pack `nestjs` (Ready) · [ADR-0001](adr/0001-stack-nestjs-nextjs.md)
- Frontend: Next.js App Router · shadcn/ui · pack `nextjs` (Ready) · [ADR-0001](adr/0001-stack-nestjs-nextjs.md)

### Project libraries
| Need (from the PRD) | Library | From | ADR |
|---|---|---|---|
| Excel reports (F13, US-39) | `exceljs` streaming writer | Approved list | – |
| Printable job order, A4 (US-23) | `pdfmake` | Approved list | – |
| Receipt pages appended to the job order printout (AC-23.6) | `pdf-lib` (MIT, pure JavaScript) | New pick, approved by the dev 2026-12-23 | [ADR-0014](adr/0014-pdf-lib-receipt-pages.md), [ADR-0015](adr/0015-pdfmake-receipt-frames.md) |
| Expiry reminder email (F4) | `nodemailer` over SMTP, MJML templates (`mjml`) | Approved list | [ADR-0005](adr/0005-email-swappable-sender.md) |
| Password hashing (F1) | `argon2` (argon2id) | Approved list | – |
| Session tokens (F1) | Built-in `crypto` (random bytes, SHA-256) | Platform | [ADR-0002](adr/0002-auth-server-sessions.md) |
| Daily reminder job (F4) | `@nestjs/schedule` | NestJS pack | [ADR-0006](adr/0006-in-process-jobs.md) |
| Sign-in rate limit (AC-01.5) | `@nestjs/throttler` | NestJS pack | – |
| File uploads (F3, F6, F7, F8, F9) | Multer through `FileInterceptor` | NestJS pack | [ADR-0004](adr/0004-private-file-storage.md) |
| MinIO object storage | `@aws-sdk/client-s3` | Approved list | [ADR-0011](adr/0011-minio-upload-storage.md) |
| Real file type check, "isn't really a PDF" (AC-09.4) | `file-type` (reads magic bytes; MIT) | New pick, approved by the dev 2026-11-24 | – |
| Thumbnails of photos and documents for lists (F8, F9) | `sharp` (install script needs `allowBuilds` approval) | Approved list | – |
| Photo resizing on the phone before upload (NFR-02) | Built-in `createImageBitmap` + canvas `toBlob` | Platform | – |
| Contact numbers `09…` / `+639…` (AC-25.1, AC-36.1) | `libphonenumber-js`, stored as E.164 | Approved list | – |
| Dates in Asia/Manila (BR-08, NFR-12) | `date-fns` + `@date-fns/tz` | Approved list | – |
| Money (BR-14) | `Prisma.Decimal` in the API; `Intl.NumberFormat('en-PH')` in the browser | Approved list | – |
| Data tables (lists everywhere) | TanStack Table | Approved list | – |
| Dashboard charts (F12) | shadcn/ui charts (Recharts) | Next.js pack | – |
| Forms, server-state cache, UI permissions | React Hook Form + Zod, TanStack Query, `@casl/react` | Next.js pack | – |
| Icons | `lucide-react` | Approved list | – |
| Reordering job order material lines (§4.10) | `@dnd-kit/core` + `@dnd-kit/sortable` | New pick, approved by the dev 2026-11-30 | [ADR-0007](adr/0007-dnd-kit-sortable-lists.md) |
| Compliance PDF preview (F3) | `pdfjs-dist` | Approved by the dev 2026-12-05 | [ADR-0008](adr/0008-pdfjs-compliance-preview.md) |
| Installable driver app (F15, US-41) | Next.js `app/manifest.ts` + hand-written `public/sw.js` | Platform, approved by the dev 2026-12-08 | [ADR-0010](adr/0010-offline-driver-pwa.md) |
| Offline outbox for driver entries and photos (F15, US-42) | Built-in IndexedDB, behind one outbox module | Platform, approved by the dev 2026-12-08 | [ADR-0010](adr/0010-offline-driver-pwa.md) |
| Page and action tutorials (F16, US-44, US-45) | Existing shadcn/Radix controls, CSS transitions, and browser preferences | Next.js pack and platform | [ADR-0013](adr/0013-browser-tour-preferences.md) |

## 4. Backend modules
One Nest module per capability under `backend/src/modules/`. A module owns its tables. Other modules call its exported service instead of querying them.

| Module | Responsibility | PRD features | Depends on |
|---|---|---|---|
| `auth` (in `src/auth/`) | Sign-in, sign-out, sessions, `/auth/me`, password change, forced change after reset, CSRF token, sign-in rate limit | F1 | users, audit |
| `authz` (in `src/authz/`) | CASL `AbilityFactory`, role rules, `PoliciesGuard`, `@Can` | F1, all | – |
| `users` (in `src/users/`) | Account administration, roles, approval permission, activation, deactivation, and password reset in T-1.1. Driver linking follows in T-4.1. | F1 | auth, lookups, audit |
| `settings` (in `src/settings/`) | System settings: reminder window (BR-09), reminder email time | F3, F4 | audit |
| `lookups` (in `src/lookups/`) | Departments, site areas, containers, vehicle companies, partners, vehicle categories, fuel stations; the shared lookup-reference check (type match, active) other modules call | F11 | audit |
| `vendors` | Vendors with generated codes | F11 | audit |
| `mechanics` | Mechanics | F11 | audit |
| `files` | Store, read, and thumbnail uploads; type and size checks; the private volume | F3, F6, F7, F8, F9 | – |
| `vehicles` (in `src/vehicles/`) | Company and personal vehicles, plate uniqueness, manual status, derived status (BR-07), vehicle profile summary. Assignments, job orders, and checklists report a vehicle's current driver, open job orders, and open trip through `VehicleActivityRegistry`, so vehicles never imports them. | F2 | lookups, audit |
| `compliance` (in `src/compliance/`) | Registration and insurance periods, overlap and void rules, compliance status (BR-08). Feeds vehicle responses, the vehicle `compliance` filter, and `initialPeriods` through `VehicleComplianceRegistry`, so vehicles never imports it. | F3 | vehicles, files, settings, audit |
| `drivers` | Driver records, license entries (renewals, edits, voids, BR-41), deactivation | F7 | lookups, files, assignments, audit |
| `assignments` | Assign, transfer, release, history, one current per driver and per vehicle | F7 | drivers, vehicles, audit |
| `fuel` | Fuel entries, odometer order, price per liter, km per liter (BR-15) | F5 | vehicles, lookups, drivers, audit |
| `job-orders` | Job orders, lifecycle state machine, approval, numbering, materials, receipts, PDF | F6 | vehicles, drivers, mechanics, spare-parts, files, audit |
| `checklists` | Trip checklists, odometer rules, inspection flags, create job order from checklist | F8 | vehicles, drivers, assignments, files, job-orders, audit |
| `car-washes` | Car wash records | F9 | vehicles, drivers, files, audit |
| `spare-parts` | Parts catalog, stock ledger (received, issued, returned, adjusted), low stock | F10 | vendors, vehicles, audit |
| `reminders` (in `src/reminders/`) | Expiring items list, header counts, daily email digest job | F4 | compliance, drivers, users, settings, mail |
| `mail` (in `src/mail/`) | `MailSender` interface, SMTP implementation, MJML templates | F4 | – |
| `dashboard` | Read-only aggregates for the dashboard widgets | F12 | vehicles, compliance, job-orders, checklists, fuel, spare-parts, audit |
| `reports` | Excel exports, one builder per report, streamed | F13 | every domain module's read services, audit |
| `audit` | Append-only audit log, before/after diffs with masking, audit log queries, per-record history | F14 | – |

**Rules that cross modules**
- **Derived vehicle status (BR-07)** is stored on the vehicle (`derivedStatus`) and recalculated by `VehiclesService.recalculateStatus(vehicleId, tx)` inside the same transaction as every change that affects it: assignment start or end, job order approval, start, hold, complete, cancel, and return to approval, plus manual status set or cleared. A stored value keeps vehicle lists filterable and dashboard counts cheap. A nightly consistency check recalculates all vehicles and logs any drift.
- **Current driver license (BR-41)** is cached on the driver as `drivers.license_expires_on`, so reminders, the Expiring page, the dashboard, reports, driver list filters, and the assignment warning keep reading one column. Only `recalculateCurrentLicense(tx, driverId)` in `src/drivers/current-license.ts` writes it, in the same transaction as every license entry create, edit, or void.
- **Compliance status (BR-08)** depends on today's date, so it's computed at query time from the periods and the reminder window, never stored. At under 300 vehicles a single grouped query is fast.
- **Odometer readings** come from fuel entries, checklists, and job orders. `VehiclesService.getLatestOdometer(vehicleId)` returns the highest of the three, for warnings and the profile (AC-06.1, AC-17.3).
- **Generated numbers:**
  - Job order numbers (BR-19) use a `document_counters` row per (type, year), incremented with `UPDATE … RETURNING` inside the create transaction. The row lock serializes concurrent creates, so there are no retries (AC-17.2). A sequence entered by hand on create or renumber raises the counter to at least that sequence in the same transaction, under the same row lock, so automatic numbers continue after the highest one used (AC-17.6). The unique `(number_year, number_seq)` constraint refuses duplicates, reported as 409 `CONFLICT` on the number field (AC-17.4, AC-17.5).
  - Part codes `SP-{NNNNN}` and vendor codes use PostgreSQL sequences (AC-33.2).
- **Stock (BR-31):**
  - Each part keeps a `currentStock` column alongside the ledger. Every movement locks the part row (`SELECT … FOR UPDATE` via `$queryRaw`), checks availability, inserts the ledger entry with `stockAfter`, and updates `currentStock` in one transaction.
  - A `CHECK (current_stock >= 0)` constraint is the last guard (AC-34.6).
  - Job order completion issues all linked lines in the same transaction as the status change (BR-22). It subtracts what was already issued to the job order by hand. A return names only the vehicle, so it's matched to that vehicle's latest issues of the part first.
- **Job order lifecycle (F6):**
  - One transition table in `job-orders` defines the allowed (from, action) → to pairs, who may do each, and which fields reset approval (AC-21.5).
  - Every transition is a conditional update (`where: { id, status: expectedFrom }`). Zero rows updated means someone else acted first, which returns 409 `JOB_ORDER_STATE_CHANGED` (AC-20.3).
  - Approve sends the `updatedAt` the approver saw as `expectedUpdatedAt`, checked in the same conditional update, so an edited job order is never approved unseen (AC-20.6). See [ADR-0017](adr/0017-required-version-on-job-order-approval.md).
- **Assignments (BR-24):**
  - Partial unique indexes on `(driver_id) WHERE ended_at IS NULL` and `(vehicle_id) WHERE ended_at IS NULL` guarantee one current assignment per driver and per vehicle.
  - The form sends the version it saw. A mismatch returns 409 `ASSIGNMENT_CHANGED` (AC-26.4).
- **Idempotency keys:** routes marked `@Idempotent()` (fuel, job order, checklist, car wash, and stock movement creates, plus end trip) go through one interceptor. It claims `(user, key)` in `idempotency_keys` before the handler runs, stores the status and body in the same transaction as the record, and replays them for 8 days, longer than the 7-day offline capture window (BR-39), so a late retry of an offline entry never creates a duplicate (changed by CR 2026-12-08). A repeat while the first is running gets 409 `IDEMPOTENCY_IN_PROGRESS`; a failure releases the key. A repeat of a saved request with different data gets 422 `IDEMPOTENCY_KEY_REUSED`, compared by a hash of the body without the fields a retry may change. A claim still unfinished after 2 minutes was cut off, so a repeat takes it over with a new claim. If the first request is somehow still running, it can no longer commit, so there's never a duplicate (AC-42.7). The nightly cleanup job purges expired keys.
- **Fuel odometer order (AC-14.3):** a vehicle's entries are ordered by purchase date, then by when they were entered. A reading must be at least the previous entry's and, when back-dated, at most the next entry's. More than 2,000 km over the previous one asks for confirmation (ODOMETER_JUMP).
- **Open checklist (BR-27):** a partial unique index on `(vehicle_id) WHERE status = 'OPEN'`. One per driver (BR-45) is checked under a lock on the driver row, with no index, so older records with two open trips stay valid.
- **Period overlap (AC-09.3):** a PostgreSQL exclusion constraint on `(vehicle_id, type, daterange(start, end, '[)'))` for non-voided periods (a renewal may start on the previous end date), plus a service check that returns a friendly message.

## 5. Authentication and authorization
- **Authentication:** username and password, verified with argon2id. On success, the API creates a random 32-byte session token, stores its SHA-256 hash in `sessions`, and sets the token in a cookie `ignition_session`: HttpOnly, Secure, SameSite=Lax, Path=/. See [ADR-0002](adr/0002-auth-server-sessions.md).
- **Every request:**
  - The auth guard hashes the cookie and loads the session with the user.
  - It refuses missing, expired, or revoked sessions and inactive users.
  - It slides the idle expiry and puts the user and ability in the request context (`nestjs-cls`).
  - Changes to role, approval permission, or status apply on the user's next request (AC-01.4).
- **Session lifetime:** office roles expire after 12 hours idle, 7 days at most. Driver sessions last 7 days from sign-in with no idle timeout, so drivers aren't signed out between the morning checklist and the evening odometer. Deactivation, password change, and password reset revoke all of that user's sessions.
- **CSRF:**
  - Each session has a random CSRF token, returned by `GET /auth/me`.
  - The frontend sends it as `X-CSRF-Token` on POST, PATCH, PUT, and DELETE, and the API compares it in constant time.
  - After a new sign-in in another tab, an open page still holds the old token. When the API answers `CSRF_TOKEN_INVALID`, the shared API client gets the new token from `GET /auth/me` and sends the request once more, only if the signed-in user is the person the page was loaded for. A form opened by a link in the old tab already has the new session's token, so the client checks who it belongs to before the first request. The token is checked before the request runs, so the retry can't create a second record.
  - SameSite=Lax is a second layer.
  - Sign-in also checks the `Origin` header against `APP_ORIGIN`.
- **Passwords (BR-02, BR-03):**
  - At least 10 and at most 64 characters, and must not contain the username.
  - A password set by an Admin sets `mustChangePassword`. Until the user changes it, only `/auth/me`, `/auth/password`, and `/auth/logout` are allowed.
- **Rate limit (AC-01.5):** `@nestjs/throttler` on `POST /auth/login` allows 5 attempts per 15 minutes per username and 20 per IP. Over the limit returns 429 `RATE_LIMITED`. One API container, so the in-memory store is enough.
- **Permissions:** CASL rules in code, one function per role in `src/authz/role-permissions.ts`. `canApproveJobOrders` on the user adds `approve` and `return` on `JobOrder`, plus `read` on `JobOrder` and its receipts, for anyone but a Driver. See [ADR-0003](adr/0003-permissions-in-code.md).

| Permission (action subject) | Admin | Fleet Officer | Maintenance Officer | Viewer | Driver |
|---|---|---|---|---|---|
| manage User, Setting, Lookup; read AuditLog | ✓ | – | – | – | – |
| read Vehicle, Driver, Assignment | ✓ | ✓ | ✓ | ✓ | own vehicle (AC-06.4) |
| create/update Vehicle, Driver, Assignment | ✓ | ✓ | – | – | – |
| read/create/update/void CompliancePeriod | ✓ | ✓ | read | read | – |
| read/create/update FuelEntry | ✓ | ✓ | – | read | – |
| read/create/update JobOrder, Receipt, transitions | ✓ | – | ✓ | read | – |
| approve/return JobOrder, plus read JobOrder and receipts | if flagged | if flagged | if flagged | if flagged | – |
| read/create/update SparePart, StockMovement | ✓ | – | ✓ | read | – |
| manage Vendor, Mechanic | ✓ | – | ✓ | read | – |
| read/create/update Checklist, CarWash | ✓ | read | ✓ | read | own (see below) |
| read Dashboard | ✓ | ✓ | ✓ | ✓ | – |
| read History (change history of vehicles, drivers, job orders, spare parts) | ✓ | ✓ | ✓ | ✓ | – |
| export Report | all | all | JO list, JO with materials, parts, stock ledger, checklists, car wash (AC-39.4) | all | – |
| read license images and full license numbers | ✓ | ✓ | – | – | – |

- **Ownership rules (conditions, not `if`s):**
  - Driver: `read Checklist { driverId: user.driverId }`, `create Checklist { driverId: user.driverId }`, `update Checklist { driverId: user.driverId, status: 'OPEN' }` (AC-30.3); the same for `CarWash` without the status condition; `read Vehicle { id: currentAssignmentVehicleId }`.
  - `user.driverId` comes from the user row on the server.
  - Self-approval (BR-20) is `cannot('approve', 'JobOrder', { submittedById: user.id }).because('Another approver must approve this job order')`. A second rule does the same for `{ approvalEditorIds: { has: user.id } }`: everyone who changed the scope or cost while the job order was For approval (AC-20.7). A return adds the submitter to the list, so a resubmission by someone else doesn't unblock them. Approval clears the list.
- **Field rules:** `licenseNumber`, `birthdate`, `contactNumber`, and the license image ids on `Driver` are readable only by Admin and Fleet Officer. Other roles get them masked (last 4 characters) or omitted, as the API spec marks.
- **License entries (US-47)** have no CASL subject of their own; the `Driver` rules cover them. Listing needs read on Driver's `licenseFront` and `licenseBack` fields, and adding, editing, or voiding needs update Driver, so only Admin and Fleet Officer get through and other roles get 403.
- **Tenancy:** single tenant.

## 6. Integrations
| System | Purpose | Protocol | Auth | Timeouts and retries | When it's down |
|---|---|---|---|---|---|
| Email provider: Brevo SMTP (free tier, 300 emails a day) on staging and production; swappable per ADR-0005 | Daily expiry digest (F4) | SMTP with STARTTLS, port 587, through the `MailSender` interface ([ADR-0005](adr/0005-email-swappable-sender.md)) | SMTP username and password from env | 10 s connection and 30 s send timeout; 3 attempts with 1 min / 5 min backoff inside the job; the job reruns every 30 min until that day's digest is sent (§8) | Logged as `reminder.email_failed`, shown on the Admin's settings page; in-app reminders keep working (AC-13.4) |

No other external systems.

## 7. Key flows
### Job order approval and completion (US-19 to US-21, BR-22)
```mermaid
sequenceDiagram
  actor M as Maintenance Officer
  actor A as Approver
  participant W as Frontend
  participant API as API (job-orders)
  participant V as VehiclesService
  participant S as SparePartsService
  participant D as PostgreSQL
  M->>W: Submit job order
  W->>API: POST /job-orders/{id}/submit
  API->>D: UPDATE status=FOR_APPROVAL WHERE id AND status=DRAFT
  API-->>W: 200 (For approval)
  A->>W: Approve
  W->>API: POST /job-orders/{id}/approve
  API->>API: CASL: approve JobOrder (not own submission or change)
  API->>D: BEGIN; UPDATE status=APPROVED WHERE id AND status=FOR_APPROVAL AND updatedAt=expected
  alt 0 rows updated
    API-->>W: 409 JOB_ORDER_STATE_CHANGED
  else updated
    API->>V: recalculateStatus(vehicleId, tx)
    API->>D: INSERT audit log; COMMIT
    API-->>W: 200 (Approved)
  end
  M->>W: Complete (after start)
  W->>API: POST /job-orders/{id}/complete
  API->>D: BEGIN; UPDATE status=COMPLETED WHERE id AND status=IN_PROGRESS
  API->>S: issueForJobOrder(lines, tx): lock parts, check stock, insert ledger
  alt not enough stock
    API->>D: ROLLBACK
    API-->>W: 422 INSUFFICIENT_STOCK with short parts
  else ok
    API->>V: recalculateStatus(vehicleId, tx)
    API->>D: INSERT audit log; COMMIT
    API-->>W: 200 (Completed)
  end
```

### Driver files a checklist with an odometer photo (US-27, US-28)
```mermaid
sequenceDiagram
  actor Dr as Driver (phone)
  participant W as Frontend
  participant API as API (checklists)
  participant F as FilesService
  participant D as PostgreSQL
  Dr->>W: Open "New trip"
  W->>API: GET /checklists/new-context
  API-->>W: Assigned vehicle (or available list), last odometer out, open checklist if any
  Dr->>W: Take odometer photo, fill inspection
  W->>W: Resize photo on the phone (max 1600 px, JPEG)
  W->>API: POST /files (multipart: photo, category ODOMETER_PHOTO)
  API->>F: Check size and real type, store under random name
  API-->>W: 201 file id
  W->>API: POST /checklists (JSON with odometerInPhotoId, Idempotency-Key)
  API->>API: CASL create Checklist {driverId}; Zod; vehicle allowed for driver; file category matches
  API->>D: BEGIN; check odometer ≥ last out; INSERT checklist (OPEN), tools; COMMIT
  alt unique (vehicle, OPEN) violated or odometer too low
    API-->>W: 422 CHECKLIST_OPEN_EXISTS / ODOMETER_BELOW_PREVIOUS
  else ok
    API-->>W: 201 checklist
  end
  Note over W: On failure the form keeps values and the uploaded file id for retry; unused uploads are removed by the nightly cleanup
```

### Driver files a trip or car wash offline (US-42, US-43, ADR-0010)
Added by CR 2026-12-08. The online flow above stays the same; offline entries replay it later.
```mermaid
sequenceDiagram
  actor Dr as Driver (installed app)
  participant W as Frontend (/m)
  participant O as Outbox (IndexedDB)
  participant API as API
  Dr->>W: Fill checklist, end trip, or car wash (no signal)
  W->>W: Same Zod checks as online; confirm > 1,000 km on the phone
  W->>O: Save entry {userId, kind, payload, photo Blobs, capturedAt, idempotencyKey, localId}
  Note over W,O: Trip context (vehicle, site areas, last odometer out) comes from the copy saved on the last online visit
  W-->>Dr: Waiting to send
  Note over W: Later: online event, app opened, or Send now
  W->>API: GET /auth/me (session check, fresh CSRF token)
  alt 401
    W-->>Dr: Sign in to send; entries kept
  else signed in as the same user
    loop each entry, oldest first
      W->>API: POST /files (each photo)
      W->>API: POST record with capturedAt, confirmWarnings, Idempotency-Key
      alt 2xx or idempotent replay
        W->>O: Delete entry; map localId to server id for a queued end trip
      else 422 rule refused
        W->>O: Mark Needs attention with the error code
      else network error
        W->>W: Stop; retry later
      end
    end
  end
```
- The outbox is first in, first out. An end trip queued after an offline start refers to the start's `localId` and is sent after it, with the server id it got.
- An entry stays on the phone until the server confirms it. Rule failures (BR-37) go to Needs attention and are never retried automatically. A 400, 403, or 404 does too, so one bad entry never blocks the queue. A 401, or a 403 `CSRF_TOKEN_INVALID` or `PASSWORD_CHANGE_REQUIRED` (the session, not the entry), pauses sending until sign-in; network errors, timeouts, 429, and 502 to 504 stop it until the next trigger. Any other 5xx, or a 409 `IDEMPOTENCY_IN_PROGRESS`, holds only that entry, plus later trip entries when it's a trip, because trips must arrive in order. After 5 such server errors, the entry goes to Needs attention, and Retry sends the same attempt with the same key. Later trips keep waiting until a trip stopped this way is saved or discarded (AC-42.7).
- Each uploaded photo's id is saved on the entry before the record is sent, so a retry reuses it and sends the same body with the same `Idempotency-Key`.
- The offline forms' context (new-context, site areas, car wash vehicle options, the open trip) is kept per user in a separate IndexedDB database, `ignition-context`, so the outbox database never needs a schema upgrade for it. Signing out deletes that user's copy. The service worker also pre-caches the offline form pages (`/m`, `/m/trips/new`, `/m/trips/end`, `/m/wash/new`, `/m/outbox`) and the `/_next/static` files they reference.
- Edit and resend from Needs attention uses a new `Idempotency-Key` and uploads the photos again, because unused uploads are deleted after a day.

### Daily expiry reminder (US-13)
```mermaid
sequenceDiagram
  participant C as Scheduler (07:00 Asia/Manila, then every 30 min)
  participant R as RemindersService
  participant D as PostgreSQL
  participant M as MailSender (SMTP)
  C->>R: runDailyDigest(today)
  R->>D: INSERT job_runs (reminder-digest, date) ON CONFLICT DO NOTHING
  R->>D: Skip if today's run is SENT, NOTHING_TO_SEND, or RUNNING for under 15 min
  R->>D: Expiring and expired periods and licenses (each driver's current license, BR-41; window from settings)
  alt nothing due
    R->>D: Mark run NOTHING_TO_SEND
  else items due
    R->>M: Send digest to active Admins and Fleet Officers (3 tries)
    alt sent
      R->>D: Mark run SENT
    else failed
      R->>D: Mark run FAILED with error; next tick retries
    end
  end
```

### Page and action tutorials (US-44, US-45)
- The frontend registers tutorials by stable page or action ID. A page offers its tutorial on first visit. An authorized action takes precedence when the user starts it. Multiple controls that start the same workflow use the same action ID.
- Once a cue is shown, remember it for this account and browser or installed-app context. Replay starts the current tutorial without touching another page or action's preference. See [ADR-0013](adr/0013-browser-tour-preferences.md).
- Use explicit local anchors and the same access checks as the host UI. If the target is absent, use the remaining available cues or end the tutorial so the user can continue.
- Keep the active control and tutorial controls sharp over the blurred surroundings. Apply short transitions to opening, moving between tips, and closing. Respect reduced motion and restore focus to a usable control when the tutorial closes. Form tutorials keep the same mounted form across steps.
- Reuse the workflow's form or confirmation surface when available. For an immediate action, show first-use guidance before invoking the original handler. Continue calls the same handler through explicit user input and preserves the workflow's permission checks, confirmation prompts, and audit behavior. Closing or replaying guidance by itself leaves the workflow untouched.

## 8. Background jobs
All jobs run in the single API container with `@nestjs/schedule` ([ADR-0006](adr/0006-in-process-jobs.md)), log start, end, and outcome, and record runs in `job_runs`. A run still marked `RUNNING` 15 minutes after it started was cut off by a restart, so the next trigger that day takes it over as a new attempt (AC-13.6). If the restart came after the email went out but before the run was recorded, a second digest is sent: a repeated reminder is better than a missed one. A digest run cut off at the last trigger of the day (18:00) isn't retried. A nightly job runs again the next night.

| Job | Trigger or schedule | What it does | Idempotency |
|---|---|---|---|
| Reminder digest | The reminder send time from settings (default 07:00 Asia/Manila), then every 30 min until 18:00 if not yet sent | Builds and emails the expiry digest (F4) | One `job_runs` row per (job, date); skips once SENT or NOTHING_TO_SEND, or while a run under 15 minutes old is RUNNING |
| Vehicle status check | 02:00 daily | Recalculates every vehicle's derived status. Changes add a system audit entry and log `vehicle.status_drift` | Pure recalculation |
| Session cleanup | 03:00 daily | Deletes sessions expired more than 7 days ago | Delete by date |
| Orphan upload cleanup | 03:30 daily | Deletes files on the volume older than 24 h that no record references (left by failed saves) | Delete by reference check |

## 9. Non-functional requirements
| NFR | How we meet it |
|---|---|
| NFR-01 Performance | Indexes on every foreign key and list filter; paginated lists (20 by default, at most 100); Prisma `select` of needed fields only; dashboard aggregates in grouped SQL; reports streamed with the exceljs writer. Checked with a seeded dataset of 300 vehicles and 5 years of data before go-live. |
| NFR-02 Mobile performance | Driver pages are small client components. Odometer and car-wash photos are resized on the phone to JPEG at most 1600 px on the longest side and 400,000 bytes before upload. Driver pages omit charts. Next.js supplies browser cache headers for build assets and Caddy compresses proxied responses. |
| NFR-03 Privacy | The API serves private uploads through `GET /files/{id}` after a CASL check on the owning record. Field rules hide license numbers, birthdates, and contact numbers from roles that don't need them. Pino redacts cookies, headers, and personal fields. Audit diffs and exports mask sensitive values. |
| NFR-04 Security | Global auth guard plus `PoliciesGuard` (routes without a declared permission fail closed); CSRF token; sign-in rate limit; `helmet`; body size limit of 1 MB for JSON and 12 MB for multipart; HTTPS with HSTS at Caddy. |
| NFR-05 Availability | Docker `restart: unless-stopped` with health checks; Uptime Kuma checks `/api/health/ready` and the web URL every minute with alerts to the team channel; deploys outside business hours. |
| NFR-06 Backup and recovery | Host cron runs `deploy/backup.sh` nightly at 02:00 Manila: a `pg_dump` and a tar of the uploads (MinIO or the Docker volume), checked against each other for MinIO, checksummed, kept 7 days on the server and copied with rclone to a private Cloudflare R2 bucket behind an encrypting `crypt` remote, where they're kept 30 days (ADR-0009, ADR-0016). Each successful run pings an Uptime Kuma push monitor, so a missed backup alerts the team. Restore drill before go-live, documented in `docs/runbooks/backup-restore.md`. RPO 24 h, RTO 4 h. |
| NFR-07 Audit | `audit_logs` table, append-only (no update or delete grants for the app's database role on it); written in the same transaction as the change by `AuditService.record(tx, …)` with a field-level before/after diff; masking of personal fields at write time. |
| NFR-08 Retention | Records kept indefinitely within the 5-year minimum. An Admin report lists drivers inactive for more than 5 years; anonymizing a driver replaces personal fields and deletes the images of every license entry, voided and replaced ones included, audited. |
| NFR-09 Compatibility | Next.js supported browsers; Playwright runs on Chromium, Firefox, and WebKit, with a mobile viewport (Pixel 7, iPhone 14) for driver flows. The driver pages install from Chrome on Android and from Safari on iOS (Add to Home Screen); offline flows are tested with Playwright `context.setOffline` (F15). |
| NFR-10 Accessibility | shadcn/ui (Radix) components with labels and focus states; Playwright with `@axe-core/playwright` on the five key flows. |
| NFR-11 Usability | Forms keep values on failed saves; API validation details shown on fields; one-screen driver checklist with large tap targets; plain error messages from `api-spec.md` codes. |
| NFR-12 Localization | Dates stored as `timestamptz` (UTC) or `date` for date-only fields; all "today" logic (compliance, reminders, numbering year) uses Asia/Manila via `@date-fns/tz`; display via `Intl` with `en-PH`. |
| NFR-13 Scale | Stateless API apart from in-memory rate limits; single container is enough. Moving to two API containers would need Redis for rate limits and a leader for jobs (new ADR). |

## 10. Environments and deployment
| Environment | Branch | Host or URL | Notes |
|---|---|---|---|
| Development | `development` | `localhost` | Native Windows apps and PostgreSQL, administered with pgAdmin. Manual smoke checks. |
| Staging | Approved `staging` commit | `ignition-staging.myfi.com.ph` | UAT with `ignition_staging` and SMTP to an allowlisted test address |
| Production | Approved release tag | `ignition.myfi.com.ph` | `ignition_prod`, staging-tested images, nightly off-site backups |

Staging and production use Docker Compose and Caddy on Ubuntu with separate databases on the central PostgreSQL 15 server. A one-off `migrate` container runs `prisma migrate deploy` during deploys. The dedicated database option adds the `postgres` service using `docker-compose.postgres.yml`. See the [external](runbooks/external-postgres.md) and [dedicated](runbooks/deploy.md) procedures.

Env vars (names only):

| Name | App | Purpose |
|---|---|---|
| `NODE_ENV` | both | Runtime mode |
| `PORT` | api | Optional listen port (default 3001) |
| `DATABASE_URL` | api, seed | PostgreSQL connection as the restricted runtime role |
| `MIGRATION_DATABASE_URL` | migrate | PostgreSQL connection as the schema owner |
| `POSTGRES_APP_PASSWORD` | postgres | Bootstrap password for the `ignition_app` role |
| `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` | seed | Username and temporary password for the first Admin |
| `APP_ORIGIN` | api | Public origin, for the sign-in Origin check and email links |
| `SESSION_COOKIE_NAME` | api | Session cookie name (default `ignition_session`) |
| `SESSION_IDLE_HOURS` | api | Office idle timeout (default 12) |
| `SESSION_MAX_DAYS` | api | Absolute session lifetime (default 7) |
| `TRUST_PROXY_HOPS` | api | Use 1 when the private API sits directly behind Caddy. Direct API processes default to 0 |
| `FILE_STORAGE_DRIVER` | api | `filesystem` by default or `s3` for MinIO |
| `UPLOADS_DIR` | api | Absolute upload path when using the filesystem |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION` | api, file copy command | MinIO S3 API origin, private bucket, and signing region (defaults to `us-east-1`) |
| `S3_PREFIX` | api, file copy command | Optional path inside the bucket, such as `uploads-staging` |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | api, file copy command | Scoped MinIO credentials from server secret configuration |
| `MAIL_TRANSPORT` | api | `smtp` (only implementation today); selects the `MailSender` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | api | SMTP connection |
| `MAIL_FROM` | api | Sender address for reminders |
| `MAIL_REDIRECT_TO` | api | Optional: on dev and staging, send every email to this address instead |
| `TZ_DISPLAY` | both | `Asia/Manila` |
| `LOG_LEVEL` | api | pino level (`info` in production) |
| `API_INTERNAL_URL` | web | API URL for server-side calls inside Docker |
| `NEXT_PUBLIC_API_URL` | web | Browser API base (`/api/v1`) |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | postgres | Database container setup |
| `DOMAIN` | caddy | Site domain for TLS |
| `IMAGE_TAG` | Compose | App and migration image tag. Use the release tag or the commit SHA when deploying |
| `COMPOSE_PROJECT_NAME` | Compose | Environment-specific project name for container and volume isolation |
| `COMPOSE_FILE` | Compose | Dedicated mode selects the base and PostgreSQL override files |
| `BACKUP_REMOTE` | backup cron | rclone destination for off-site copies, e.g. `ignition-offsite:production` |
| `BACKUP_DIR` | backup cron | Local backup folder (default `$HOME/ignition-backups`) |
| `BACKUP_PGSERVICE` | backup cron | External database backup connection from the libpq service file |
| `BACKUP_UPLOADS_SOURCE` | backup cron | rclone path of the MinIO bucket or prefix. Leave unset for the Docker uploads volume |
| `BACKUP_UPLOADS_CA_CERT` | backup cron | Optional CA certificate for that MinIO connection |
| `BACKUP_PING_URL` | backup cron | Optional Uptime Kuma push URL called after a successful backup |

The PostgreSQL schema owner applies migrations. The API and seed use the environment's restricted runtime login, which can insert and read audit rows. External runtime grants are scoped to the environment's database. Local and CI API tests connect to an isolated PostgreSQL instance using `TEST_DATABASE_URL` and `TEST_MIGRATION_DATABASE_URL`.

Caddy is the public entry point. It terminates TLS, routes `/api` to the backend, and routes all other requests to the standalone frontend. The app and migration images run as the Node user. Dedicated PostgreSQL data and Compose-managed Caddy certificates use named volumes. Filesystem uploads use the named volume at `/app/uploads`. MinIO is also supported with a private bucket or prefix.

## 11. Observability
- Business events at `info`: `auth.login_succeeded`, `auth.login_failed`, `job_order.transitioned`, `stock.moved`, `reminder.digest_sent`, `reminder.email_failed`, `vehicle.status_drift`, `report.exported`. IDs only, no personal data.
- Health: `/api/health/live` and `/api/health/ready` (database and configured upload storage reachable); the frontend has `/healthz`.
- Development uses manual health checks. The production availability plan calls for uptime monitoring and team alerts.
- The Admin settings page shows the last reminder run and its outcome.

## 12. Security and privacy
- **Personal data:** driver names, birthdates, contact numbers, license numbers and images, personal-vehicle owner names, and user names. Handled per RA 10173: role-restricted reads, field rules, masking in lists, exports, and audit diffs, never logged, and retention review (NFR-08).
- **Uploads:**
  - Checked by size and by real type (magic bytes via `file-type`, not the extension or the browser's MIME type).
  - Stored under random UUID names outside any web root.
  - Served with `Content-Disposition` and `X-Content-Type-Options: nosniff`, never inline as HTML.
  - SVG and HTML are always refused.
- **Broken access control:**
  - Every record read goes through `accessibleBy`, so another driver's checklist returns 404.
  - API tests cover every role per endpoint (`authorization.md` Tests).
- **Account takeover:** argon2id, rate-limited sign-in, a generic error message, session revocation on password change, and forced change of Admin-set passwords.
- **Financial data:** fuel and job order amounts stored as `Decimal(18,2)` in PHP; every change audited with before/after values.
- **Secrets:** only in server `.env` files; `.env.example` lists names.
- **Offline driver app (F15):**
  - The service worker caches only the app shell and static assets, never API responses or files. The cached `/m` page shells hold only the signed-in driver's own name and role; signing out deletes them (#197), and so does signing in, since an expired session never signs out (#200). The saved trip context in `ignition-context` is keyed by user id and deleted on sign-out. `sw.js` is served with `Cache-Control: no-cache`, and the CSP allows `worker-src 'self'`.
  - Outbox entries (checklist and car wash fields with odometer and wash photos) stay in IndexedDB on the driver's own phone until the server confirms them. Each entry carries its user id, and only that user's session sends it (BR-38).
  - Sending checks the session with `GET /auth/me` first and uses its fresh CSRF token.

## 13. Risks and open questions
- [x] Domain: subdomains of the company domain (`ignition.`, `staging.ignition.`, `dev.ignition.`); exact domain to fill in at deployment setup. (Answered 2026-11-24)
- [x] Off-site backup target: a private Cloudflare R2 bucket, encrypted by rclone before upload (ADR-0016). (Answered 2026-12-27)
- [x] SMTP: Brevo free tier for staging and production, with SPF/DKIM on the company domain. (Answered 2026-11-24)
- [x] `file-type` approved. `sharp`'s install script is approved when it's installed. (Answered 2026-11-24)
- Risk: a single VPS is a single point of failure. Mitigated by nightly off-site backups, a 4-hour restore target, and an Uptime Kuma alert. Acceptable for an internal tool at this scale.
- Risk: in-process jobs stop if the API container is down at 07:00. Mitigated by the 30-minute retry ticks until 18:00.
- Risk: phone photo uploads over weak signal. Mitigated by resizing before upload, keeping form data on failure, a 12 MB upload cap, and the offline outbox (F15).
- Risk: Safari can clear IndexedDB for a site that isn't added to the home screen, losing waiting entries. Mitigated by `navigator.storage.persist()`, the install prompt for drivers (AC-41.2), and showing waiting counts on the driver home (AC-43.4).

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-24 | First draft |
| 0.2 | 2026-11-26 | Checklist flow uses two-step uploads (POST /files, then JSON with the file id), as decided in the API spec |
| 0.3 | 2026-11-26 | Approvers also get read access to job orders and receipts, as in the legacy system (found in the UI flows step) |
| 0.4 | 2026-11-27 | Record native Windows development and manual local health checks. |
| 0.5 | 2026-12-08 | Installable, offline-capable driver pages (PRD v1.0 F15, ADR-0010): manifest and service worker, IndexedDB outbox, offline filing flow, capture time, idempotency replay extended to 8 days. |
| 0.6 | 2026-12-11 | Document runtime and migration database roles, seed settings, and separate test URLs (#4). |
| 0.6 | 2026-12-11 | Document the Compose stack, image tags, Caddy routing, volumes, and Docker smoke checks (#6). |
| 0.6 | 2026-12-11 | Record the login Origin check, session cookie rotation on password change, and trusted proxy setting (#9). |
| 0.6 | 2026-12-11 | Document user validation, password reset limits, and the Users module and its dependencies (#16). |
| 0.6 | 2026-12-11 | Document lookup uniqueness, ordering, settings validation, and shared lookup reference checks (#18). |
| 0.6 | 2026-12-11 | Document vehicle list filters, ownership, plate conflicts, history permission, and database constraints (#20). |
| 0.6 | 2026-12-11 | Define compliance status priority, period overlap and constraints, list behavior, and initial periods (#22). |
| 0.6 | 2026-12-11 | Document user email and eligibility for the reminder digest, with the reminder API, mail module, and schedule (#24). |
| 0.6 | 2026-12-11 | Document fuel odometer rules, idempotency and retry responses, and fuel entry constraints (#30). |
| 0.6 | 2026-12-11 | Document the nightly vehicle status repair, system audit entry, and drift verification (#55). |
| 0.6 | 2026-12-11 | Cover desktop and phone browsers, Pixel 7 performance, and the 400,000-byte client photo budget (#56). |
| 0.6 | 2026-12-11 | Document nightly off-site backups, restore drills, and incident response. See ADR-0009 (#59). |
| 0.6 | 2026-12-11 | Document job order material reordering and cost layout, the form breadcrumbs, and dnd-kit (ADR-0007) (#125). |
| 0.6 | 2026-12-11 | Document PDF.js (ADR-0008), compliance document previews and downloads, and their test coverage (#151). |
| 0.6 | 2026-12-11 | Document home-screen installation, offline page and shell caching, and the install browser journey (#197). |
| 0.6 | 2026-12-11 | Document capture-time validation and clock drift, end trip idempotency, the eight-day replay window, and coverage (#198). |
| 0.6 | 2026-12-11 | Document outbox send order, retry and sign-in behavior, retained photo IDs, and coverage (#199). |
| 0.6 | 2026-12-11 | Document offline forms and saved context, outbox review and sign-out behavior, and the offline driver journey (#200). |
| 0.6 | 2026-12-11 | Document the private MinIO driver, cutover, environment prefixes, and storage verification. See ADR-0011. |
| 0.6 | 2026-12-11 | Document the optional API port and its default of 3001. |
| 0.7 | 2026-12-15 | Record the staging and production domains, external PostgreSQL as the default, and the dedicated PostgreSQL option (#211). |
| 0.8 | 2026-12-15 | Describe client-side page and form tutorials and browser-local visibility preferences for F16. See ADR-0013, approved by the dev on 2026-12-15. |
| 0.9 | 2026-12-15 | Extend tutorial entry points to all authorized action workflows, including those with immediate effects. Approved by the dev on 2026-12-15. |
| 0.10 | 2026-12-17 | Describe hand-entered job order numbers: the counter moves past them and duplicates return 409 (PRD v3.1, AC-17.4 to AC-17.6). Approved by the dev on 2026-12-17. |
| 0.11 | 2026-12-23 | Describe driver license entries, the cached current license written by `recalculateCurrentLicense`, and their permissions and reminders (#298). |
| 0.12 | 2026-12-23 | Print job order receipts after the form: pdfmake builds the form, `sharp` normalizes JPG and PNG receipts, and `pdf-lib` appends PDF receipt pages (PRD v3.6, AC-23.6). See ADR-0014, approved by the dev on 2026-12-23. |
| 0.13 | 2026-12-23 | pdfmake lays out every printout page and pdf-lib only embeds PDF receipt pages (ADR-0015); the printout bundles Roboto Mono (SIL OFL 1.1) for the JO number and part codes (#332). |
| 0.14 | 2026-12-28 | Back up MinIO uploads and keep the off-site copies in Cloudflare R2 (ADR-0016): update NFR-06 and the off-site target, and add `BACKUP_UPLOADS_SOURCE` and `BACKUP_UPLOADS_CA_CERT` (#59). |
| 0.14 | 2026-12-28 | Check the job order version in the same update that approves it (AC-20.6, #364). |
| 0.14 | 2026-12-28 | Add the second self-approval rule to the permissions (BR-20, AC-20.7, #365). |
| 0.14 | 2026-12-28 | Describe when an interrupted job run is taken over (AC-13.6, #366). |
| 0.14 | 2026-12-28 | Accept `Idempotency-Key` on job order creates (AC-17.7, #368). |
| 0.14 | 2026-12-28 | Describe how the API client replaces an old CSRF token (#369). |
| 0.14 | 2026-12-28 | Store the idempotent response with the record, take over abandoned keys after 2 minutes, and hold only the failing outbox entry (AC-42.7, #371). |
| 0.14 | 2026-12-28 | Refuse a saved `Idempotency-Key` sent with different data (#380). |
| 0.14 | 2026-12-28 | Describe how completion counts parts already issued by hand (BR-22, #382). |
| 0.14 | 2026-12-28 | Let checklists report a vehicle's open trip through `VehicleActivityRegistry` (AC-07.6, #384). |
| 0.14 | 2026-12-28 | Check one open checklist per driver under a lock on the driver row (BR-45, #385). |
| 0.14 | 2026-12-28 | Add the stock ledger to the Maintenance Officer's exports (AC-39.4, #386). |
| 0.14 | 2026-12-28 | Name both job order reports in the export permissions (AC-39.4, #418). |
| 0.15 | 2026-12-28 | Link ADR-0017, which records the required `expectedUpdatedAt` on approve (AC-20.6, #364). |
