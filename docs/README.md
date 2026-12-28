# Ignition (Vehicle Management System): project docs

A rebuild of the company's fleet management system in Oriental Mindoro, on a new stack with a new data model and a new interface. It tracks vehicles and their registration and insurance compliance, fuel usage, job orders (repairs and maintenance), drivers and their assignments, daily trip checklists, car washes, and spare parts, with a dashboard and Excel reports. The legacy PHP/CodeIgniter system is the behavioral reference, not the spec: its known quirks are fixed instead of copied.

## Project brief
- **Problem:** The current system has grown hard to maintain (an old PHP framework that breaks on newer PHP, inconsistent rules, public uploads, no real audit trail, manual vehicle status, no stock ledger). The team wants a clean, scalable, maintainable system that's easy for office staff and drivers to use.
- **Users and roles:**
  - Admin: users, lookups, settings, full access.
  - Fleet Officer: vehicles, registration and insurance, drivers, assignments, fuel usage, reports.
  - Maintenance Officer: job orders, spare parts, vendors, mechanics, car wash, and daily checklists (all records).
  - Viewer: read-only dashboard and reports (management).
  - Driver: their own daily checklists and car washes; read-only view of their assigned vehicle.
  - "Can approve job orders" is a permission an Admin grants per user, to any role except Driver.
- **Stakeholders and approvers:** the dev approves the planning docs and signs off UAT.
- **First-release must-haves:** everything below goes into release 1; the first three are the priority.
  1. Fuel usage (vehicles and containers)
  2. Vehicle registration and insurance, with expiry tracking
  3. Job orders with approval, materials, costs, receipts, and a printable PDF
  4. Vehicles, drivers, and driver–vehicle assignments
  5. Daily checklists with odometer readings and photos, and car wash records
  6. Spare parts with a stock movement ledger, vendors, and mechanics
  7. Dashboard, Excel reports, users and roles, and a structured audit trail
- **Vehicle-centered design:** the vehicle is the system's core record.
  - A vehicle profile page brings together its details, current driver, compliance, fuel, job orders, checklists and odometer, car washes, and parts.
  - Vehicle status is derived from what happens (assignments, open job orders, compliance) instead of being set by hand.
  - The dashboard opens on fleet readiness: available, in service, and non-compliant vehicles, plus upcoming renewals.
  - Odometer, fuel, and job orders combine into per-vehicle distance, fuel efficiency, and cost.
- **Constraints:**
  - Deadline: no fixed date; milestones are set at sprint planning.
  - Data: start fresh. Nothing is migrated from the old MySQL database.
  - Integrations: email for expiry reminders (registration, insurance, driver license), shown in-app as well. Needs an SMTP provider. No SMS, no payments.
  - Personal data (RA 10173): driver names, birthdates, contact numbers, license numbers and license images, personal-vehicle owner names. Financial data: fuel PO and invoice amounts, job order costs, spare part prices (money as decimals).
  - Scale: under 100 vehicles and under 50 users. One server is enough.
  - Time zone: Asia/Manila for display. Dates are stored in UTC.
- **Sources:** [inputs/2026-11-24-legacy-system-reference.md](inputs/2026-11-24-legacy-system-reference.md), the legacy system reference

## Documents

The `1.0.0` release baseline is recorded in the [`v1.0.0` tag](https://github.com/vitalminds-devops/myfi-vms/tree/v1.0.0/docs). This table tracks current document versions.

| Document | Path | Status | Version | Updated |
|---|---|---|---|---|
| PRD | [prd.md](prd.md) | Approved | 3.10 | 2026-12-28 |
| Tech design | [tech-design.md](tech-design.md) | Approved | 0.15 | 2026-12-28 |
| Data model | [data-model.md](data-model.md) | Approved | 0.5 | 2026-12-28 |
| API spec | [api/api-spec.md](api/api-spec.md) · [api/openapi.yaml](api/openapi.yaml) | Approved | 0.6 | 2026-12-28 |
| UI pages and flows | [ui-flows.md](ui-flows.md) | Approved | 0.9 | 2026-12-28 |
| Test plan | [test-plan.md](test-plan.md) | Approved | 0.8 | 2026-12-28 |
| Build plan | [build-plan.md](build-plan.md) | Approved | 0.21 | 2026-12-27 |

Statuses progress from Not started to Draft to Approved. Standalone edits to an Approved document return it to Draft for review. Release entries retain the status of the document because the task PRs approved the changes.

## Runbooks and references

| Document | Path | Status | Version | Updated |
|---|---|---|---|---|
| Deployment | [deploy.md](runbooks/deploy.md) | Draft | 0.3 | 2026-12-15 |
| External PostgreSQL | [external-postgres.md](runbooks/external-postgres.md) | Draft | 0.3 | 2026-12-28 |
| Backup and restore | [backup-restore.md](runbooks/backup-restore.md) | Draft | 0.4 | 2026-12-28 |
| Incident response | [incidents.md](runbooks/incidents.md) | Draft | 0.3 | 2026-12-28 |
| Legacy migration handoff | [legacy-migration-handoff.md](runbooks/legacy-migration-handoff.md) | Draft | 0.3 | 2026-12-23 |
| Design system | [DESIGN.md](../DESIGN.md) | Approved | 0.2 | 2026-12-28 |
| Backend setup | [README.md](../backend/README.md) | Reference | 0.1 | 2026-12-11 |

## Decisions (ADRs)
| ADR | Title | Status |
|---|---|---|
| [0001](adr/0001-stack-nestjs-nextjs.md) | Stack: NestJS backend and Next.js frontend | Accepted |
| [0002](adr/0002-auth-server-sessions.md) | Authentication: server-side sessions in an HttpOnly cookie | Accepted |
| [0003](adr/0003-permissions-in-code.md) | Permission source: CASL rules in code, plus the per-user approval flag | Accepted |
| [0004](adr/0004-private-file-storage.md) | File storage: private Docker volume served through the API | Accepted |
| [0005](adr/0005-email-swappable-sender.md) | Email: nodemailer over SMTP behind a swappable MailSender interface | Accepted |
| [0006](adr/0006-in-process-jobs.md) | Background jobs: in-process scheduler with a run log, no Redis | Accepted |
| [0007](adr/0007-dnd-kit-sortable-lists.md) | Drag-to-reorder lists with dnd-kit | Accepted |
| [0008](adr/0008-pdfjs-compliance-preview.md) | PDF.js for compliance document previews | Accepted |
| [0009](adr/0009-offsite-backups-rclone.md) | Off-site backups with a host cron script and an rclone remote | Accepted |
| [0010](adr/0010-offline-driver-pwa.md) | Offline driver app: manifest, hand-written service worker, and an IndexedDB outbox | Accepted |
| [0011](adr/0011-minio-upload-storage.md) | Private upload storage in MinIO | Accepted |
| [0012](adr/0012-mariadb-snapshot-reader.md) | MariaDB snapshot reader for the legacy migration CLI | Accepted |
| [0013](adr/0013-browser-tour-preferences.md) | Browser-local tutorial preferences | Accepted |
| [0014](adr/0014-pdf-lib-receipt-pages.md) | pdf-lib for receipt pages in the job order printout | Accepted; page assembly superseded by 0015 |
| [0015](adr/0015-pdfmake-receipt-frames.md) | pdfmake lays out receipt pages; pdf-lib only embeds PDF receipts | Accepted |
| [0016](adr/0016-r2-backups-of-minio-uploads.md) | Back up MinIO uploads and keep the off-site copies in Cloudflare R2 | Accepted |
| [0017](adr/0017-required-version-on-job-order-approval.md) | Require the seen version when approving a job order | Accepted |

## Change requests
Client requests made after planning, one row each, logged by `/change-request`. Decisions: Already covered, Accepted, Later, Declined, Ask the client.

| Date | Request | Decision | IDs | Tasks |
|---|---|---|---|---|
| 2026-12-15 | Guided in-app tutorials. Request relayed by the dev: “Client wants to have a tour feature.” | Accepted | F16, US-44, US-45 | T-7.1 to T-7.4 (M7) |
| 2026-12-15 | Expand the first version of guided tutorials to all signed-in page types. | Accepted | F16, AC-44.2, AC-44.3, AC-44.6 | T-7.2, T-7.3, T-7.5 to T-7.8 (M7) |
| 2026-12-15 | Apply the New vehicle example to all signed-in action workflows in the first version. | Accepted | F16, US-45 | T-7.1, T-7.4, T-7.9 to T-7.14 (M7) |
| 2026-12-17 | Editable JO numbers. Client request relayed by the dev: “Clients wants the JO number to be editable because sometimes the jo number are not in sequence.” Approved scope: optional sequence on create, a **Change JO number** action on any status, year from the date requested, automatic numbers continue after the highest, audited. | Accepted | AC-17.1, AC-17.4 to AC-17.6, BR-19, BR-21 | T-8.1 (M8) |
| 2026-12-17 | Separate OR and CR registration documents. Requested by Ms. Medelyn Magundayao, relayed by the dev: “separate the document/image upload for registration, OR and CR.” Approved scope: each registration period keeps its dates and number and has two required documents, the OR and the CR, each with its own View and Download. Insurance is unchanged. | Accepted | F3, AC-09.1, AC-09.5, AC-11.1, AC-12.5 | T-8.2 (M8) |
| 2026-12-17 | Show all vehicles in the Driver's checklist picker. Client request relayed by the dev: “list all the vehicles even the under repair or maintenance vehicles.” Approved scope: add Under repair and Under maintenance vehicles; Disposed and Out of service stay hidden. | Accepted | AC-27.1a | T-8.3 (M8) |
| 2026-12-17 | Show all vehicles in the Driver's car wash picker, including Under repair and Under maintenance. | Already covered | AC-31.1 | — |
| 2026-12-22 | Top load compliance. Requested by Ms. Medelyn Magundayao, relayed by the dev: “add topload compliance. its another compliance besides OR CR and insurance.” Approved scope: a third compliance type for vehicles marked Has top load, with periods, a reference number, and one document like insurance; it counts toward overall compliance and reminders; Not applicable when the flag is off, keeping existing periods. | Accepted | F3, US-46, AC-06.1, AC-12.1, BR-08, BR-11, BR-12, BR-40 | T-8.4, T-8.5 (M8) |
| 2026-12-22 | Driver license renewals. Request from the dev: “add also a feature for renewal of license similar to registrations/insurance/topload where we just add renewed license.” Approved scope: Admins and Fleet Officers add a renewed license with a later expiry and new front and back images; earlier licenses stay in a License history; entries can be edited or voided; number, type, and issue date stay on the driver; existing licenses become each driver's first entry. | Accepted | F7, US-47, AC-25.1, AC-25.4, BR-41 | T-8.6, T-8.7 (M8) |
| 2026-12-23 | Enhanced job order printout. Team suggestion from the dev: “lets enhance the job order printable.” Approved scope: a titled-section form with a fixed company logo, name, and address header, a verification QR code, a status stamp, and a page footer (page X of Y, printed on and by); multiple pages with nothing cut off; vehicle details, a materials table that matches the form (line number, part code, remarks), a cost summary with the amount in words, and notes; Requested, Approved, Completed, Noted, and Received by lines with dates and role designations; every attached receipt printed after the form, with pdf-lib for PDF receipts (ADR-0014). | Accepted | AC-23.1 to AC-23.6, ADR-0014 | T-8.8 (M8) |
| 2026-12-27 | Odometer corrections without a new photo. Client request relayed by the dev and approved on 2026-12-23 (#338). Approved scope: correcting an odometer in or out on a checklist keeps the existing photo; a new photo can still replace it; starting and ending a trip still need their photo. | Accepted | AC-30.1, BR-28 | T-8.9 (M8) |
| 2026-12-27 | Refuse trips over 10,000 km. Raised by the dev after an impossible odometer reading could still be saved: “I can still save it”. Approved scope: a trip over 10,000 km is refused and can't be confirmed, on End trip, Edit checklist, and trips filed offline; trips over 1,000 km, up to 10,000 km, still ask for confirmation. | Accepted | AC-28.3, AC-28.4, AC-30.1, AC-42.1, BR-42 | T-8.10 (M8) |
| 2026-11-27 | Use Windows and local PostgreSQL for development, with manual health checks | Accepted | M0 | T-0.14 (#15) |
| 2026-11-27 | Waive branch protection for the private repository | Accepted | M0 | T-0.1 (#2), T-0.6 (#7) |
| 2026-12-05 | Compliance document preview and download. Client wording relayed by the dev: “Client wants the view document to be viewable in the system with a spearate download button.” | Accepted | AC-12.2 to AC-12.4 | T-1.12 (M1) |
| 2026-12-05 | Replace the placeholder logo with the Ignition brand assets. | Already covered | Brand (PRD §10) | — |
| 2026-12-05 | Reports page enhancement. Request from the dev: “lets improve our reports page by adding previews and more.” Approved scope: a sample of real rows per worksheet, worksheet tabs, and quick date ranges. | Accepted | AC-39.5 to AC-39.7 | T-5.8, T-5.9 (M5) |
| 2026-12-08 | Driver picker in the user form: mark drivers who already have a login and explain an empty list. Request from the dev: “In creating a user specifically a driver, linking is quite confusing.” | Accepted | AC-03.7 | T-6.8 (M6) |
| 2026-12-08 | Pick the driver record first for a Driver user and fill in their name from it (editable). | Accepted | AC-03.8 | T-6.8 (M6) |
| 2026-12-08 | Show login status on the driver record and add an Admin-only **Create login** action. | Accepted | AC-25.6 | T-6.8 (M6) |
| 2026-12-08 | Installable driver app with offline filing (PWA). Request from the dev: “I want to make this as pwa also so that the drivers can just download a pwa version.” Approved scope: install on Android and iOS, plus offline checklists, end trip, and car washes through an Outbox. Moves the Later item “Offline mode” into the first release. | Accepted | F15: US-41 to US-43, BR-36 to BR-39; NFR-09; ADR-0010 | T-6.9 to T-6.12 (M6) |
