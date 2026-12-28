# VMS legacy migration handoff

> Status: Draft · Version 0.3 · Updated 2026-12-23 · Owner: VMS engineering

The owner accepted the local UI rehearsal. A fresh disposable rehearsal verified the timestamp fix against all 38 workbook vehicles, and repeat verification passed. The next engineering task is to prepare the development-capable loader. Development and production imports are pending. The execution command accepts only the disposable rehearsal database.

The [migration implementation specification](../superpowers/specs/2026-12-02-legacy-migration-foundation.md) documents the existing CLI and data rules. This handoff covers the work and decisions still needed.

## 1. Preserve the accepted baseline

- [x] Rehearsed the revised batch in a separate local PostgreSQL cluster on port 55433. The local review UI at `http://localhost:3400` uses that batch. The original 38-vehicle rehearsal is separately available on port 55432.
- [x] Verified **385 business records**, including 39 vehicles, 61 drivers, 33 insurance periods, 40 registration periods, 53 job orders, 149 material lines, and 10 receipts.
- [x] Verified **205 attachment references and checksums**. A repeat run verified the committed records and files without duplication.
- [x] Reconciled materials at **PHP 280,358.00**, other costs at **PHP 12,340.00**, and job order totals at **PHP 292,698.00**. The 2026 counter was 66 in the empty rehearsal.
- [x] Recorded **41 deferrals**, including 25 personal vehicles, one driver, eight voided compliance periods, and seven compliance periods with insufficient document evidence. Driver assignments are outside scope.
- [x] Compared the vehicle workbook with the revised rehearsal. All 38 workbook plates matched. The additional vehicle is the approved backhoe. On December 3, 2026, the rehearsal showed 10 compliant, 17 expired, and 12 missing. Five insurance periods account for the gap between the workbook's 15 compliant vehicles and the rehearsal's 10.

The reviewed local plan fingerprint is `e45c0a537a7f629764fddf04b16f70cf5f521fd346b089ca8a7768c72e79ab7c`. This identifies the completed rehearsal only. Use a new plan fingerprint for each changed input or destination.

Private evidence is under the ignored `migration-workspace/` directory. Preserve the SQL dump, workbook, original uploads, approved resolution manifests, and the latest rehearsal's `reports/migration-plan.json`, `rehearsal-verification.json`, `excel-reconciliation.json`, and file manifest. The active revised rehearsal is under `migration-workspace/rehearsal-backhoe/`. Keep personal data, credentials, and detailed evidence in the private workspace.

## 2. Resolve timestamps and rerun the rehearsal

**Owner** Backend migration engineer, with fleet staff confirming legacy display expectations.

- [x] Traced the timestamp from the legacy `DATETIME` through the mapper and PostgreSQL. For the sample, the source and original workbook both show `2025-03-25 22:38:32`. The mapper produces `2025-03-25T14:38:32.000Z`, and PostgreSQL formats it as `22:38:32` in Asia/Manila. A direct comparison of the original workbook with the fresh database found **38 matches and zero discrepancies**. The vehicle list has no creation-time field. The comparison used database values formatted in Manila time.
- [x] Tested MariaDB `DATETIME` and `TIMESTAMP` separately. `DATETIME` is stable across MariaDB session timezones; `TIMESTAMP` changes with the session timezone. The source host timezone is Asia/Singapore and the migration reader session uses UTC. Checked the PostgreSQL `timestamptz` write path and date-only day preservation. Regression tests cover missing update timestamps and receipt and job order timestamps.
- [x] Confirmed that Prisma `createMany` shifted timestamps when the PostgreSQL session used a non-UTC timezone. Prisma read-back masked the shift. Backend PostgreSQL connections now set `timezone=UTC` and preserve the configured schema search path. Type checking, lint, 253 backend unit tests, and 25 driver API integration tests passed.
- [x] Generated plan `748957fc50493c0ed3fca29ed58e4bae2c393e3ed73527ffac66c496f8dfd8f7` and loaded it into a fresh disposable PostgreSQL cluster with independent uploads. Repeat verification returned `VERIFIED_UNCHANGED` for 385 business records, 205 files, 41 deferrals, and PHP 292,698.00 in total job order costs. Sample job order `TIMESTAMP` and receipt `DATETIME` instants match their tested conversions. Results are in the private `migration-workspace/rehearsal-timestamp-utc/reports/` directory. The earlier approved UI rehearsal remains available for comparison.

**Done when** Stored instants and displayed dates agree with the verified source semantics, and the fresh rehearsal has no unexplained differences.

## 3. Prepare a development-capable loader

**Owner** Backend migration engineer and database operator.

- [x] Add a dedicated read-only development planner. It requires a loopback `vms_dev` target with schema `public`, the absolute path to an existing separate development upload directory, and the legacy timezone. Its fingerprint includes the destination and supplemental source inputs.
- [x] Added `development-load` for an empty local development fleet and exact retries. It uses a separate writer, the exact approved plan fingerprint, the reviewed upload path, and an explicit attribution approval flag. Its empty-destination check covers every imported business table, including mechanics. The original rehearsal command retains its target guard.
- [x] Ran the development dry run against the restored reader and the reviewed post-reset fingerprint. It mapped 385 records and 205 attachments without applying the import. The private report is `migration-workspace/development-plan/reports/development-load-dry-run.json`.
- [x] Agreed and provisioned the additive tracking schema and least-privilege grants on local `vms_dev`. The database operator installed `vms_migration.runs`, `vms_migration.id_map`, and the non-superuser `vms_dev_migration_writer`; the dedicated planning reader remains read-only. Shared destinations still need separate approval and grants.
- [x] Approved the rehearsed actor attribution for fingerprint `3cb1448c048cd37d4f42703059d0435d2f5274e54a92482d56cdd1d2ad6f5144`: create inactive historical actors and use the inactive importer for required relationships without a verified actor. Existing accounts and roles were preserved.
- [x] Add reviewed natural-key reuse for existing vehicles, drivers, and job orders. The plan reports compared field differences and fingerprints matched destination snapshots. Approval of the exact plan fingerprint authorizes reuse; execution verifies the snapshots and job order counter maxima again under table locks. Committed runs retain those snapshots so verification and exact retries detect later changes. Matched records are never updated. Sequence collisions, personal-vehicle identity conflicts, job-order relationship mismatches, and child imports involving matched parents remain blocked when the loader cannot prove relationships, attachments, compliance periods, and financial totals are safe.
- [ ] Prove matched records and exact retries preserve destination values in a new disposable database. Keep the accepted development load available for comparison.
- [x] Verified job-order creation against the exact rehearsal table locks in a disposable E2E schema. The API waited on the migration lock, then allocated sequence 11 from an existing counter floor of 10. The existing 20-request concurrency test also returned consecutive numbers. Reordered rehearsal locks to follow the app write order for vehicles, counters, job orders, files, compliance periods, and receipts, preserving the highest counter value.
- [ ] Confirm destination storage permissions, same-filesystem staging and hard-link support, and file size and checksum checks. Test partial publication, stale manifests, database rollback, interruption before and after commit, and concurrent execution. Document how operators distinguish an uncommitted run from a committed one.
- [ ] Review the seven disputed periods with fleet staff. The accepted batch excludes them. To include any later, obtain the matching registration document or insurer evidence showing the vehicle and dates, verify the reference, and issue a revised plan. The current migration scope keeps the 25 personal vehicles, assignments, and other deferred modules outside this batch.

The local development tracking setup reuses `vms_migration.runs` and `vms_migration.id_map`. The database operator installed them before execution. The planning reader has SELECT access only; the dedicated writer has the minimum grants required for approved inserts, lookup reuse, counter reconciliation, and tracking records. The target identity, tables, and representative writer privileges were checked before loading. Shared destinations still require separate deployment and grant review.

### Local writer setup for operator review

The command uses the separate PostgreSQL login `vms_dev_migration_writer`. The operator provisioned the tracking tables and grants on local `vms_dev` before execution. Use PostgreSQL 17 or later for the table `MAINTAIN` privilege used by the import lock. The [PostgreSQL lock documentation](https://www.postgresql.org/docs/current/sql-lock.html) describes which privileges allow the selected lock mode.

```sql
CREATE SCHEMA IF NOT EXISTS vms_migration;
CREATE TABLE IF NOT EXISTS vms_migration.runs (
  plan_fingerprint text PRIMARY KEY,
  input_digest text NOT NULL,
  committed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  summary jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS vms_migration.id_map (
  source_system text NOT NULL DEFAULT 'vms-legacy-mariadb',
  source_key text NOT NULL,
  target_model text,
  target_id uuid,
  plan_fingerprint text NOT NULL REFERENCES vms_migration.runs(plan_fingerprint),
  disposition text NOT NULL CHECK (disposition IN ('CREATED', 'MATCHED', 'DEFERRED_BY_SCOPE')),
  PRIMARY KEY (source_system, source_key),
  CHECK ((target_id IS NULL) = (disposition = 'DEFERRED_BY_SCOPE'))
);

GRANT CONNECT ON DATABASE vms_dev TO vms_dev_migration_writer;
GRANT USAGE ON SCHEMA public, vms_migration TO vms_dev_migration_writer;
GRANT SELECT, INSERT, MAINTAIN ON TABLE
  public.vehicles, public.drivers, public.compliance_periods, public.job_orders,
  public.job_order_materials, public.job_order_receipts, public.files,
  public.mechanics, public.lookup_values, public.document_counters
TO vms_dev_migration_writer;
GRANT INSERT, MAINTAIN ON public.users TO vms_dev_migration_writer;
GRANT SELECT (id, username, first_name, middle_name, last_name, role, is_active, can_approve_job_orders)
ON public.users TO vms_dev_migration_writer;
GRANT UPDATE (last_value, updated_at) ON public.document_counters TO vms_dev_migration_writer;
GRANT SELECT ON public.job_order_events, public.stock_movements TO vms_dev_migration_writer;
GRANT SELECT, INSERT ON vms_migration.runs, vms_migration.id_map TO vms_dev_migration_writer;
```

Use the same source, reader, timezone, workspace, and upload settings as the approved development plan. Set `MIGRATION_DEVELOPMENT_DATABASE_URL` through local secret configuration and `MIGRATION_ALLOW_WRITE=true` for the guarded command. The attribution flag approves the rehearsed policy for this batch. It creates inactive historical actors and uses the inactive importer for required relationships without verified historical actors. Confirm that policy before supplying the flag.

```powershell
pnpm.cmd run migration development-load --dry-run --approve-plan FINGERPRINT --as-of 2026-12-03
pnpm.cmd run migration development-load --execute --approve-plan FINGERPRINT --as-of 2026-12-03 --approve-rehearsed-attribution
pnpm.cmd run migration development-load --verify --approve-plan FINGERPRINT --as-of 2026-12-03 --approve-rehearsed-attribution
```

Dry run uses the planning reader with `MIGRATION_ALLOW_WRITE=false`. It validates the plan and maps the source rows without publishing files or changing PostgreSQL. Execute only after backups and authorization. Keep the same approved fingerprint for verification and retry. The writer can load into a populated destination when the exact reviewed plan identifies safe natural-key matches. It preserves matched records and active lookup values. Unmatched destination conflicts and unsafe child merges remain blockers.

**Done when** A disposable test with existing data proves approved matches and retries preserve destination records, and operators have a tested recovery procedure and target-specific runbook.

## 4. Generate the development read-only plan

**Owner** Database operator, with engineering reviewing the output.

Use the isolated MariaDB reader and a separate private workspace containing the same approved resolutions and uploads. The planner requires a loopback PostgreSQL connection and an explicit target URL. Configure an approved development read connection that satisfies those checks. If development is remote and unavailable through the current planner's connection rules, establish and approve the access design first. Keep real credentials in local secret configuration.

- [x] Confirmed the local development target is `vms_dev` and the application uses the repository's default `uploads/` directory. Prepared a separate ignored `migration-workspace/development-plan/` workspace from the verified timestamp rehearsal's uploads and resolutions, with a local launcher.
- [x] Configured the dedicated development reader and successfully connected to local `vms_dev`. The planner reads `public.vehicles`, `public.drivers`, `public.job_orders`, and `public.document_counters`.

On the Windows workstation with the prepared launcher, run these from the repository root. Enter the dedicated reader's credentials at the prompt. Windows protects the saved password for the current Windows account.

```powershell
Get-Credential | Export-Clixml -LiteralPath 'migration-workspace/development-plan/reader.clixml'
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File migration-workspace/development-plan/plan-local.ps1
```

From `backend/` after setting the connection variables:

```powershell
$env:MIGRATION_ALLOW_WRITE = 'false'
pnpm.cmd run migration inspect
pnpm.cmd run migration development-plan --as-of 2026-12-03
```

- [x] Generated the first read-only development plan from the isolated snapshot and saved it as `migration-workspace/development-plan/reports/development-plan.json`. The planner verified the target schema and all 205 attachment references. It found nine existing job order numbers that need identity review. Those matches block 35 material lines and three receipts until the parent orders are reconciled.
- [x] Regenerated the development plan after the operator reset the local database and restored the reader grants. The planner checked `vms_dev/public` as of December 3, 2026 and found zero existing vehicles, zero target matches, zero blockers, 385 create candidates, 41 deferrals, and 205 verified attachments. The proposed 2026 job order counter floor is 66. Review fingerprint `3cb1448c048cd37d4f42703059d0435d2f5274e54a92482d56cdd1d2ad6f5144` in the private development report.
- [x] The owner approved fingerprint `3cb1448c048cd37d4f42703059d0435d2f5274e54a92482d56cdd1d2ad6f5144` and the documented attribution policy. The earlier rehearsal plan remains in its own workspace.

**Done when** The development plan reflects the confirmed target, with all existing-record decisions documented and zero unresolved execution blockers.

## 5. Execute and sign off in development

**Owner** Database operator executes. Engineering reconciles. The VMS owner checks the UI.

- [x] The database operator confirmed fresh database and upload backups and a successful isolated restore before execution. The destination schema includes the nullable driver issue date and the tracking tables. Keep backup identifiers and restore evidence in the operator's private records.
- [ ] Record the approved fingerprint, import cutoff, deploy version, operator, application-write controls, and recovery contacts. Use the development command once implemented and approved.
- [x] Verified the development load and replay. Fingerprint `3cb1448c048cd37d4f42703059d0435d2f5274e54a92482d56cdd1d2ad6f5144` reports **385 business records**, **205 files**, **41 deferrals**, **658 mappings**, and totals of **PHP 280,358.00** materials, **PHP 12,340.00** other costs, and **PHP 292,698.00** overall. Verification returned `VERIFIED_UNCHANGED`; replaying execute returned the same status without inserting duplicates. Reports are in the private `migration-workspace/development-plan/reports/` directory.
- [x] The VMS owner approved the development UI sign-off on 2026-12-04, covering vehicle ownership, license images and dates, compliance document links, job order status, materials, and receipts.
- [x] Saved the UI sign-off in the private `migration-workspace/development-plan/reports/ui-signoff.json` report.

## 6. Prepare and execute production after separate approval

**Owner** Release owner authorizes. Production database operator executes. Fleet owner signs off.

- [ ] Confirm the final snapshot cutoff, scope, deferred records, raw source fingerprint, and deployment version. Confirm whether any development findings require a new rehearsal.
- [ ] Generate a production-specific read-only plan using an approved reader. Independently verify destination identity, schema, grants, upload volumes, active counters, and existing records. Resolve every unexpected conflict.
- [ ] Verify fresh database and storage backups and document how to restore them together. Assess writes made after the backup before any recovery. Schedule the agreed controls for affected application writes and assign a go/no-go owner.
- [ ] Record separate production authorization for the exact fingerprint, target, and execution window. Confirm the production loader and recovery commands are in the approved runbook. The current `rehearsal --execute` command is scoped to a disposable target.
- [ ] Execute once, verify immediately, and publish an aggregate reconciliation summary to the owner. Keep source and per-record evidence private. Record all deferrals so they can be reviewed later.
- [ ] After sign-off, remove temporary access through the normal access process and retain evidence according to the project's retention rules. Keep the original source read-only.

## 7. Legacy car wash import

**Owner** Backend engineer prepares. The operator runs each environment: development, then staging, then production.

Source: the legacy car wash export (an HTML `.xls` export of 54 rows) and its `car_wash/` photos, kept in the ignored `migration-workspace/carwash-legacy/`. The main legacy batch didn't cover car washes. The importer works through the API as an office user (Admin or Maintenance Officer). Each wash is a `POST /files` (`CAR_WASH_PHOTO`) followed by `POST /car-washes`. The app's validation, thumbnails, audit log, and storage apply unchanged.

Decisions (#328):
- Double-submits are rows with the same vehicle, wash date, driver, and identical photo bytes. Only the first is imported, which turns 54 rows into 47 washes.
- Two rows from December 2025 have no photo. Each gets a generated "No photo – legacy record" placeholder image, and its notes start with `[Legacy import: no photo in legacy system]`. The driver name comes from the legacy notes.
- One photo used for two different wash dates is imported for both washes.
- Some legacy JPEGs were cut short. The server's strict check rejects them, but they decode in full when read leniently. The importer re-saves those as clean JPEGs and keeps their EXIF data. The dry run marks them `ready (truncated photo repaired)`.
- Every imported wash's notes start with `[Legacy import]`. The wash date is preserved. Created by and created at are the importer account and the run time.
- Photos that no row references aren't imported.

Prerequisites per environment: every plate and driver exists, and the vehicles are company vehicles in service. Legacy driver names map to Ignition drivers through a reviewed `migration-workspace/carwash-legacy/driver-map.json`.

From `backend/`, with `IMPORT_API_URL`, `IMPORT_USERNAME`, and `IMPORT_PASSWORD` set for the target environment:

```powershell
pnpm.cmd run car-washes:import-legacy ../migration-workspace/carwash-legacy
pnpm.cmd run car-washes:import-legacy ../migration-workspace/carwash-legacy --execute
```

The default is a dry run. It resolves every vehicle and driver, checks photo type and size, and lists washes that already exist. It writes nothing. `--execute` skips washes already present for the same vehicle, date, and driver, so a rerun after an interruption is safe. Review the dry run before each execute, and confirm a fresh backup first on staging and production.

## Recovery decision for any stopped run

1. Record the run ID or plan fingerprint and retain the file manifest, logs, and database tracking state.
2. If the tracking row committed, verify records and files before any action. Leave pre-existing or referenced files in place.
3. If it did not commit, verify that any published artifact belongs to that run and that the database does not reference it. Use only the approved recovery procedure or safe retry.
4. If committed data differs or subsequent application writes occurred, stop and escalate to the database operator. Work out targeted correction or coordinated recovery before restoring a backup.

## Change log

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-11 | Document reuse of destination records, exact-plan approval, snapshot checks, and remaining preservation and retry verification. |
| 0.3 | 2026-12-23 | Add section 7, Legacy car wash import (#328). |
