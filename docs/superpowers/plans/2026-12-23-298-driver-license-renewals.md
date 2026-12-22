# #298 (T-8.6) Driver license renewals API: plan

**Goal:** license entries per driver (expiry, front and back images, void fields). Admins and Fleet Officers can add, edit, and void them. The current license (BR-41) drives every expiry read.

**Decided with the dev (2026-12-23):** `drivers.license_expires_on` stays as a **cached copy** of the current entry's expiry. Only `recalculateCurrentLicense(tx, driverId)` (`src/drivers/current-license.ts`) changes it after create, in the same transaction, the same way vehicle `derivedStatus` works. Reminders, the digest, the Expiring page, the dashboard, reports, the driver list filters and sorts, and the AC-26.5 warning all keep reading that column and don't change. #299 is stacked on this branch.

## Schema and migration (needs the dev's OK)
- New `DriverLicense` model, table `driver_licenses`:
  - `id`, `driverId`, `expiresOn` (Date)
  - `frontFileId?` and `backFileId?`, both unique with Restrict. They're nullable because anonymized and legacy drivers may have no images; the API always requires both.
  - `createdById?` (null on migrated rows), `voidReason?`, `voidedAt?`, `voidedById?`, `createdAt`, `updatedAt`
  - Index `(driverId, voidedAt, expiresOn)`.
- `Driver` drops `license_front_file_id` and `license_back_file_id` and keeps `license_expires_on`.
- One migration: create the table, copy `INSERT … SELECT` one entry per driver (expiry plus both image ids, `created_at` = driver's), then drop the two columns. The DDL comes from `prisma migrate diff` and the data step is written by hand.

## API (mirrors compliance periods)
| Endpoint | Rule |
|---|---|
| `GET /drivers/{driverId}/licenses` | Every entry, voided ones included, sorted by latest expiry. Each entry has its images, who added it, and when. |
| `POST /drivers/{driverId}/licenses` | `{ expiresOn, frontFileId, backFileId }`. The driver must be active and not anonymized. The expiry must be after the current expiry; otherwise 422 `LICENSE_NOT_LATER` with the current expiry (AC-47.2). Also after the driver's issue date (AC-25.3). |
| `PATCH /driver-licenses/{licenseId}` | Changes `expiresOn` and/or images. A voided entry is refused. The issue-date rule still applies. |
| `POST /driver-licenses/{licenseId}/void` | `{ reason }`. Voiding the last non-voided entry is refused with 422 `LAST_LICENSE`. |

- **CASL:** no new subject (changed while building). Listing needs read on Driver's `licenseFront`/`licenseBack` fields; add, edit, and void need `update` on Driver. Only Admins and Fleet Officers have those; every other role gets 403.
- **Every write:** `FOR UPDATE` on the driver, then `recalculateCurrentLicense`.
- **Audit:** under `DriverLicense` with `driver_license.created`, `.updated`, and `.voided`.
- **Images:** `files.lockForAttachment(..., 'LICENSE_IMAGE')` as today, and front and back must differ.
- **`POST /drivers`:** still takes the expiry and images, and creates the first entry.
- **`PATCH /drivers`:** drops `licenseExpiresOn`, `licenseFrontFileId`, and `licenseBackFileId` (AC-47.5); the strict schema then returns 400. The current edit form sends only dirty fields, so it keeps working unless someone edits the expiry or images, which #299 removes.
- **`DriverView` keeps its shape:** `licenseExpiresOn`, and `licenseFront`/`licenseBack` taken from the current entry. The frontend needs no change in this PR.

## Pure rule (unit-tested)
`pickCurrentLicense(entries)`: the non-voided entry with the latest `expiresOn`; on a tie, the newest `createdAt`. Tests cover voided entries, an early renewal, a void falling back to the previous entry, and ties.

## Data safety
- **`licenseImageResolver`:** a file belongs to an entry, voided ones included. It also counts as referenced if the audit log has it as `frontFileId`/`backFileId` `from` on a `DriverLicense`, so a replaced image is kept (AC-47.4) and the orphan sweep skips it. Reading still needs `licenseFront`/`licenseBack` read access.
- **Anonymize (NFR-08):** null the image references on every entry, then delete those files and the replaced ones from the audit log.

## Other writers to update
- `prisma/seed-dev.ts`, `prisma/seed-volume.ts`, `test/factories/driver.factory.ts`: create a first entry.
- `scripts/migration/rehearsal-mapping.ts` (legacy import), plus `rehearsal.ts`/`plan.ts` and their specs if they read the image columns.
- `authz/role-permissions.ts` and its spec.

## Tests
- **Unit:** `pickCurrentLicense`; the role-permission matrix for `DriverLicense`.
- **API** (`drivers-licenses.e2e-spec.ts`):
  - add a renewal; the driver's expiry and status follow it
  - refuse an expiry that isn't later
  - edit with a replaced image that's still downloadable
  - void with a reason, falling back to the previous entry
  - refuse voiding the last entry
  - 403 for Maintenance Officer, Viewer, approver, and Driver
  - images only through `GET /files/{id}` with the existing check
  - anonymize deletes every entry's images
- **Migration test:** `setupTestDatabase` gets an optional "stop before migration X". The test inserts a driver with an expiry and images, applies the new migration, and reads back one entry.
- **Regression:** the existing drivers, reminders, dashboard, and assignments e2e (TC-25.x, TC-13.x, TC-26.5) keep passing with the factory change.

## Risks
- No local Docker, so the API and migration tests run in CI (see memory).
- Until #299 merges, the edit form's expiry and image fields return 400 if changed.

## Docs impact
- **Data model:** add the `DriverLicense` entity, ERD edge, and indexes; Driver loses the image columns, and `license_expires_on` is documented as a cache of BR-41.
- **API:** add `listDriverLicenses`, `createDriverLicense`, `updateDriverLicense`, `voidDriverLicense`; `updateDriver` drops the three fields; error codes `LICENSE_NOT_LATER` and `LAST_LICENSE`.
- **Test plan:** add TC-47.1 to TC-47.5, plus the migration and anonymize cases.
- **Tech design:** the permissions table gets `DriverLicense`.
- **Change note:** `docs/changes/298-driver-license-renewals.md`.
