# VMS legacy migration handoff

> Status: Draft · Version 0.1 · Updated 2026-12-03 · Owner: VMS engineering

The owner accepted the local UI rehearsal. The next engineering task is to resolve the eight-hour vehicle creation timestamp discrepancy and verify the fix on a new disposable database. Development and production imports are pending. The checked-in execution command only accepts the disposable rehearsal database.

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

- [ ] Use the archived source and Excel comparison to trace a sample vehicle through the raw MariaDB value, source column type, mapper output, Prisma write, stored PostgreSQL instant, API response, and UI display. All 38 workbook creation timestamps agree with the archived source. All 38 rehearsal creation times formatted in Asia/Manila came out eight hours earlier. The root cause is still unverified.
- [ ] Test MariaDB `DATETIME` and `TIMESTAMP` separately. Check the source session timezone, host timezone independence, and the PostgreSQL column and conversion path. Keep date-only fields on the same calendar day. Cover missing update timestamps and receipt and job order timestamps in the regression tests.
- [ ] Correct the conversion or persistence layer after confirming where the shift occurs. Run backend type checking, lint, migration tests, and the existing integration tests that cover the affected behavior.
- [ ] Generate a fresh plan and load it into a new disposable database with independent uploads. Confirm the matched vehicle timestamps against Excel, sample timestamps in the other imported modules, and repeat verification. Reconcile the baseline counts, files, totals, and deferrals. Keep the accepted rehearsal available for comparison.

**Done when** Stored instants and displayed dates agree with the verified source semantics, and the fresh rehearsal has no unexplained differences.

## 3. Prepare a development-capable loader

**Owner** Backend migration engineer and database operator.

- [ ] Add explicit development target configuration and a guarded execution path. Keep the existing rehearsal guard. Bind authorization to the exact target database, schema, upload location, and approved plan fingerprint. Test rejection of wrong targets, stale plans, and missing authorization.
- [ ] Agree on the additive tracking schema and least-privilege grants. The rehearsal creates tracking tables in `vms_migration` locally. Shared destinations need approved deployment and writer grants. Use a separate read-only role for planning.
- [ ] Resolve historical actors against the actual development users. Confirm requester versus creator and submitter semantics. Approve any inactive historical identity or importer fallback explicitly. Preserve existing accounts and roles. The rehearsal used a local inactive importer for required links where the historical role was unverified.
- [ ] Support existing destination records. Confirm natural-key matches before reusing UUIDs, preserve destination values, report differences, and block child imports where merging them would break relationships or financial totals. The current rehearsal loader supports a fresh fleet or exact committed replay.
- [ ] Verify affected application writes and counter allocation under concurrent load. Choose targeted locking or an approved brief pause of affected writes based on the outcome. Preserve the counter maximum across existing and imported sequences.
- [ ] Confirm destination storage permissions, same-filesystem staging and hard-link support, and file size and checksum checks. Test partial publication, stale manifests, database rollback, interruption before and after commit, and concurrent execution. Document how operators distinguish an uncommitted run from a committed one.
- [ ] Review the seven disputed periods with fleet staff. The accepted batch excludes them. To include any later, obtain the matching registration document or insurer evidence showing the vehicle and dates, verify the reference, and issue a revised plan. The current migration scope keeps the 25 personal vehicles, assignments, and other deferred modules outside this batch.

**Done when** A disposable test with existing data proves approved matches and retries preserve destination records, and operators have a tested recovery procedure and target-specific runbook.

## 4. Generate the development read-only plan

**Owner** Database operator, with engineering reviewing the output.

Use the isolated MariaDB reader and a separate private workspace containing the same approved resolutions and uploads. The planner requires a loopback PostgreSQL connection and an explicit target URL. Configure an approved development read connection that satisfies those checks. If development is remote and unavailable through the current planner's connection rules, establish and approve the access design first. Keep real credentials in local secret configuration.

From `backend/` after setting the connection variables:

```powershell
$env:MIGRATION_ALLOW_WRITE = 'false'
pnpm.cmd run migration inspect
pnpm.cmd run migration plan --as-of 2026-12-03
```

- [ ] Confirm `LEGACY_DATABASE_HOST`, `LEGACY_DATABASE_PORT`, `LEGACY_DATABASE_NAME`, `LEGACY_DATABASE_USER`, and `LEGACY_DATABASE_PASSWORD` select the isolated snapshot with SELECT-only grants. Set `MIGRATION_WORKSPACE` and `LEGACY_UPLOAD_ROOT` for the private copy. Use `MIGRATION_TARGET_DATABASE_URL` for the development reader.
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
