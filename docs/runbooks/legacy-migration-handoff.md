# VMS legacy migration handoff

> Status: Draft · Version 0.1 · Updated 2026-12-04 · Owner: VMS engineering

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
- [ ] Add guarded development execution after the tracking and historical actor decisions below. Keep the existing rehearsal guard. Bind execution authorization to the exact approved plan fingerprint and test rejection of stale plans and missing authorization.
- [ ] Agree on the additive tracking schema and least-privilege grants. The rehearsal creates tracking tables in `vms_migration` locally. Shared destinations need approved deployment and writer grants. Use a separate read-only role for planning.
- [ ] Resolve historical actors against the actual development users. Confirm requester versus creator and submitter semantics. Approve any inactive historical identity or importer fallback explicitly. Preserve existing accounts and roles. The rehearsal used a local inactive importer for required links where the historical role was unverified.
- [ ] Support existing destination records. Confirm natural-key matches before reusing UUIDs, preserve destination values, report differences, and block child imports where merging them would break relationships or financial totals. The current rehearsal loader supports a fresh fleet or exact committed replay.
- [ ] Verify affected application writes and counter allocation under concurrent load. Choose targeted locking or an approved brief pause of affected writes based on the outcome. Preserve the counter maximum across existing and imported sequences.
- [ ] Confirm destination storage permissions, same-filesystem staging and hard-link support, and file size and checksum checks. Test partial publication, stale manifests, database rollback, interruption before and after commit, and concurrent execution. Document how operators distinguish an uncommitted run from a committed one.
- [ ] Review the seven disputed periods with fleet staff. The accepted batch excludes them. To include any later, obtain the matching registration document or insurer evidence showing the vehicle and dates, verify the reference, and issue a revised plan. The current migration scope keeps the 25 personal vehicles, assignments, and other deferred modules outside this batch.

The proposed development tracking setup reuses `vms_migration.runs` and `vms_migration.id_map`. The database operator would install them before execution. The planning reader needs SELECT on the application tables it inspects and no write permissions there. The loader's dedicated writer needs the minimum grants required for the approved inserts, lookup reuse, counter reconciliation, and tracking records. Keep schema creation and ownership with the database operator. The selected lock strategy determines any additional privileges and must be tested on a disposable database before approving the grants.

**Done when** A disposable test with existing data proves approved matches and retries preserve destination records, and operators have a tested recovery procedure and target-specific runbook.

## 4. Generate the development read-only plan

**Owner** Database operator, with engineering reviewing the output.

Use the isolated MariaDB reader and a separate private workspace containing the same approved resolutions and uploads. The planner requires a loopback PostgreSQL connection and an explicit target URL. Configure an approved development read connection that satisfies those checks. If development is remote and unavailable through the current planner's connection rules, establish and approve the access design first. Keep real credentials in local secret configuration.

- [x] Confirmed the local development target is `vms_dev` and the application uses the repository's default `uploads/` directory. Prepared a separate ignored `migration-workspace/development-plan/` workspace from the verified timestamp rehearsal's uploads and resolutions, with a local launcher.
- [ ] Have the development database operator provision or identify a dedicated SELECT-only PostgreSQL login. The current planner queries `public.vehicles`, `public.drivers`, `public.job_orders`, and `public.document_counters`. The login needs CONNECT to `vms_dev` and USAGE on `public`. Save that login locally in the prepared workspace before generating the actual plan.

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

- [ ] Confirm `LEGACY_DATABASE_HOST`, `LEGACY_DATABASE_PORT`, `LEGACY_DATABASE_NAME`, `LEGACY_DATABASE_USER`, and `LEGACY_DATABASE_PASSWORD` select the isolated snapshot with SELECT-only grants. Set `MIGRATION_WORKSPACE` and `LEGACY_UPLOAD_ROOT` for the private copy. Set `MIGRATION_TARGET_DATABASE_URL` for the development reader, `MIGRATION_DEVELOPMENT_UPLOAD_ROOT` to the absolute path of the application's upload directory, and `LEGACY_TIMEZONE=Asia/Manila` for the reviewed snapshot. The planner writes `reports/development-plan.json` inside the private workspace.
- [ ] Review target identity, schema constraints, application grants, counts, candidate matches, resolutions, attachments, and all fingerprints in the private report. A populated database may report `BLOCKED` while identity review is pending. The fixed as-of date reproduces the accepted comparison and must be recorded with the plan.
- [ ] Have the owner approve changes to scope or identity mappings and the exact development fingerprint. Keep the earlier rehearsal plan in its own workspace.

**Done when** The development plan reflects the confirmed target, with all existing-record decisions documented and zero unresolved execution blockers.

## 5. Execute and sign off in development

**Owner** Database operator executes. Engineering reconciles. The VMS owner checks the UI.

- [ ] Back up the development database and upload storage. Record backup IDs and test their restore in an isolated target. Confirm the destination schema includes the approved nullable driver issue date migration and tracking schema.
- [ ] Record the approved fingerprint, import cutoff, deploy version, operator, application-write controls, and recovery contacts. Use the development command once implemented and approved.
- [ ] Verify loaded and matched IDs, row counts, foreign keys, file sizes and SHA-256, exact financial totals, per-year counter floors, status calculation, and the deferral ledger. Check for unintended audit events, workflow events, inventory movements, and notifications. Compare against the destination-specific plan where existing development data changes absolute totals.
- [ ] Review the UI with the owner. Spot-check vehicle ownership, license images and dates, compliance document links, job order status, materials, and receipts.
- [ ] Replay the identical approved plan to verify stable IDs and zero duplicates. Save reconciliation and UI sign-off in the private workspace.

## 6. Prepare and execute production after separate approval

**Owner** Release owner authorizes. Production database operator executes. Fleet owner signs off.

- [ ] Confirm the final snapshot cutoff, scope, deferred records, raw source fingerprint, and deployment version. Confirm whether any development findings require a new rehearsal.
- [ ] Generate a production-specific read-only plan using an approved reader. Independently verify destination identity, schema, grants, upload volumes, active counters, and existing records. Resolve every unexpected conflict.
- [ ] Verify fresh database and storage backups and document how to restore them together. Assess writes made after the backup before any recovery. Schedule the agreed controls for affected application writes and assign a go/no-go owner.
- [ ] Record separate production authorization for the exact fingerprint, target, and execution window. Confirm the production loader and recovery commands are in the approved runbook. The current `rehearsal --execute` command is scoped to a disposable target.
- [ ] Execute once, verify immediately, and publish an aggregate reconciliation summary to the owner. Keep source and per-record evidence private. Record all deferrals so they can be reviewed later.
- [ ] After sign-off, remove temporary access through the normal access process and retain evidence according to the project's retention rules. Keep the original source read-only.

## Recovery decision for any stopped run

1. Record the run ID or plan fingerprint and retain the file manifest, logs, and database tracking state.
2. If the tracking row committed, verify records and files before any action. Leave pre-existing or referenced files in place.
3. If it did not commit, verify that any published artifact belongs to that run and that the database does not reference it. Use only the approved recovery procedure or safe retry.
4. If committed data differs or subsequent application writes occurred, stop and escalate to the database operator. Work out targeted correction or coordinated recovery before restoring a backup.
