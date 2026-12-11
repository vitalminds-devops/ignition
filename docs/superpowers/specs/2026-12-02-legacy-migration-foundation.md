# Legacy migration foundation and source audit

> Status: Draft · Version 0.2 · Updated 2026-12-11 · Owner: VMS engineering

## Scope and delivery

M1 delivers `inspect`, a standalone pnpm command that reads a restored local MariaDB snapshot and an explicitly selected local PostgreSQL destination. It inventories the approved snapshot scope and captures live schema metadata and initial issues for review. The tool runs outside Nest and has no database write or file import command. Production execution requires a separate authorization in M7.

The business scope covers company vehicles (`ownership_id = 2`), all drivers, insurance, registration and job orders for included vehicles, plus materials and receipts for included orders. Personal vehicles (`ownership_id = 1`) and their descendants are deferred. Missing parents or unknown ownership are separately accounted for. A left join preserves company vehicles without detail records. Required lookup values and historical identities will be resolved from included records. Source credentials and sessions, assignments, fuel, checklists, washes, odometer tracking, standalone repairs and maintenance, inventory, stock movements and activity logs are outside the import.

The supplied phpMyAdmin dump is at `migration-workspace/source/vms_db_12_02_2026.sql`, covered by the existing ignore rule. Scope counts supplied for regression are 39 company vehicles, 25 deferred personal vehicles, 62 drivers, 41 insurance, 47 registration, 53 job orders, 149 materials, 10 receipts, 401 business records and 222 attachment references. The inspector computes counts from the connected snapshot. Attachment references count populated slots by category, including repeated filenames. File existence, contents and uniqueness are M4 checks.

A separate read-only check of the dump's INSERT data reproduced every stated baseline count. It also found company vehicle ID 32 without details, five included company detail records with missing categories, 19 zero license issue dates, and three soft-deleted insurance and five soft-deleted registration records. This is an offline check. Reproduce these results after restoring MariaDB before approving an import.

## Repository discovery

The monorepo uses separate pnpm projects. `backend` is Node 24 TypeScript ESM with `tsx` for standalone scripts, Vitest for unit tests and Prisma 7 with `@prisma/adapter-pg`. `backend/src/prisma/prisma-client.ts` configures the generated client and adapter, including the selected schema and statement timeout. The inspector reuses it. The script uses the migration-specific environment only. `DATABASE_URL` is for the app and `MIGRATION_DATABASE_URL` is the repository's Prisma schema-deployment setting.

| Domain | Reuse and constraints |
| --- | --- |
| Vehicles | `vehicle-status.ts` defines the plate key and ranks repair, maintenance, assignment and availability. The vehicle migration makes the key unique and requires company/category for company vehicles and owner fields for personal ones. `VehiclesService.recalculateStatus` uses registered activity readers. Manual status needs a reason. Recover missing company/category, review unmapped statuses and preserve legacy status separately. |
| Drivers | `driver-rules.ts` defines the license key and contact handling. The database enforces a unique key, strictly ordered issuance and expiry, and unique front/back links per respective column. App creation requires both images and supports Philippine mobile normalization. Preserve original strings in restricted records if transforming them. Confirm zero dates, suspicious expiry and reversed ranges from evidence. |
| Compliance | The compliance SQL enforces required reference and document, strict date order and an ACTIVE GiST exclusion by vehicle/type using `[start, end)`. `compliance-status.ts` computes current coverage. The void-field CHECK requires a reason, timestamp **and actor** for VOIDED records. The dump has `deleted_at` and no verified void actor. Decide whether to approve an explicit migration attribution model or an additive constraint change before M5. Preserve historical deletion evidence regardless. |
| Lookups and mechanics | Lookups are unique by `(type, name_key)` and relations are restricted. `LookupsService` trims and lowercases names. Vehicle seeds use labels such as `Toktok` and `Lite Ace`, while the dump uses labels ending in `Vehicles`. Confirm semantic aliases before matching. Compare only required lookup values and referenced mechanics. |
| Users | `users.email` and username are unique. `require_driver_link` makes `role = DRIVER` equivalent to a non-null, unique driver link. Driver accounts cannot approve job orders. `AuthService` checks active status and verifies Argon2id hashes. Prefer verified existing actors, prove `requested_by` semantics and keep unknown nullable actors unknown. If an approved historical driver user is needed, create the Driver before that User, then attach Files through nullable Driver file links. |
| Job orders | `job_orders` stores both unique number and unique `(number_year, number_seq)`. The creator is required. Workflow actors are nullable and the SQL has no status-to-actor CHECK. Lifecycle services enforce transitions and can create events, inventory changes and other effects. Preserve historical dates, audit incompatible combinations and apply the approved complaint fallback. The checklist link is nullable. `job-orders.service.ts` increments `document_counters` on the `(type, year)` row with an atomic update. Reconcile monotonically under the same row-level coordination. |
| Materials and receipts | Lines are unique by `(job_order_id, line_no)` with positive line/quantity and nonnegative unit price. `order-costs.ts` uses Prisma Decimal and half-up rounding. Legacy `total_cost` is a stored generated column. Receipt `file_id` is unique and both receipt and file require an uploader. Do not invoke normal material or receipt creation workflows. |
| Storage and auditing | `FilesService` uses category/UUID storage keys, exclusive `wx` writes and optional `.jpg` thumbnails. `file-content.ts` checks detected MIME against the filename extension. All three migration categories accept PDF, JPEG or PNG up to 5 MiB. Image uploads produce thumbnails up to 320 by 320. The existing upload path truncates long original names, so the migration must flag those for review. Files are served via authorization on the owning record. `@Audit` routes feed an interceptor and the audit log is append-only for `vms_app`. No historical application events will be generated by the CLI. |

The full Prisma schema and checked-in SQL cover foreign keys, partial unique assignment indexes, stock sign checks, checklist relationships and role grants. No `CREATE TRIGGER` appears in the checked-in migration SQL. The inspector queries live PostgreSQL catalogs for columns, enum values, constraints, indexes, triggers and effective table privileges so deployed differences are visible. Compose and `deploy/postgres/init-app-role.sql` separate migration ownership from `vms_app`, whose grants vary by table and exclude compliance and audit deletion. Existing e2e setup applies the SQL in per-suite schemas under a dedicated test database. The local PostgreSQL service is installed, but its intended database identity and inspection credentials were not supplied. The claimed empty vehicle table requires a live count.

## M1 implementation plan

1. Add `mysql2` as a direct backend dev dependency using the already locked version. Add the pnpm script and include scripts in backend type checking. Use existing Zod, Prisma, `tsx` and Vitest.
2. Validate explicit local endpoints and database identities. MariaDB must be the restored InnoDB snapshot with a dedicated SELECT account. Use a read-only repeatable-read transaction for each database and check the connected identities before business inspection. Accept a PostgreSQL schema explicitly via the connection URL. Keep report paths independent of the shell working directory.
3. Read schema catalogs, inspect ownership codes, inventory business rows and attachment slots without selecting credentials or filenames, and emit initial anomalies using source IDs and fixed messages. Query the actual PostgreSQL vehicle count. Save `inspection.json`, `anomalies.json` and `anomaly-summary.md` in the restricted workspace and print aggregate counts.
4. Exercise config rejection, ownership filtering, orphan handling, missing company details, counts and anomaly reporting with synthetic Vitest fixtures. Run the repository checks and exercise the CLI. A live end-to-end run requires an isolated restored MariaDB and a confirmed local target.

Docs impact: this internal tool has no PRD, API, UI or application data model changes. This spec records its testing and technical decisions without editing the release build plan.

## Inspect a local snapshot

Restore the original dump into an isolated MariaDB instance bound to loopback. Use a MariaDB version compatible with 10.4.32, keep the dump's session settings for zero dates, and let the server compute the stored generated material totals. Create a dedicated reader with `USAGE` and schema-level `SELECT` on the restored database. Supply a separate local PostgreSQL URL for the intended destination with `SELECT` on `vehicles`. Catalog lookups report effective powers for that role. Use numeric loopback hosts without tunnels to shared systems.

Supply these through the environment using the repository's normal secret handling. The values below describe the supported settings and defaults.

| Variable | Value |
| --- | --- |
| `LEGACY_DATABASE_HOST` | `127.0.0.1` by default, or `::1` |
| `LEGACY_DATABASE_PORT` | `3307` by default |
| `LEGACY_DATABASE_NAME` | Required, for example `vms_legacy_snapshot` |
| `LEGACY_DATABASE_USER` | Required, for example `migration_reader` |
| `LEGACY_DATABASE_PASSWORD` | Required reader password |
| `MIGRATION_TARGET_DATABASE_URL` | Required, for example `postgresql://inspection_reader:<password>@127.0.0.1:5432/vms_local?schema=public`. Supply the password privately and percent-encode URL delimiters in credentials. The only supported query parameter is `schema`, with default `public`. |
| `MIGRATION_WORKSPACE` | Existing private directory, defaults to the repository's ignored `migration-workspace`. Relative paths are resolved from the repository root. |
| `MIGRATION_ALLOW_WRITE` | `false` |

Restrict the workspace and its reports to authorized users. On Windows, set the directory ACL before starting. On POSIX, the CLI creates `reports/` with mode `0700` and report files with mode `0600`. Run from `backend/` after installing dependencies with pnpm and generating the repository's Prisma client.

```powershell
pnpm run migration inspect
pnpm exec vitest run test/migration
```

The command reports aggregate inventory in the terminal and writes `inspection.json`, `anomalies.json` and `anomaly-summary.md` under `reports/`. `inspection.json` includes table counts, deferred IDs, unclassified IDs, schema catalogs, target shape checks and the observed target vehicle count. A populated target is a review finding. An exit code of `0` means the inspection completed with a readable target inventory even when it found source import blockers. `1` means an unsupported schema or an incomplete target inventory, `2` means invalid configuration or command, and `3` means inspection or report I/O failed. Review report timestamps when a command fails, since prior reports can remain in place.

## Open decisions and next milestones

- Preserve DATE as calendar values, treat dump TIMESTAMP values in UTC (`SET time_zone = '+00:00'`), and confirm the zone of historical DATETIME values before conversion. `Asia/Manila` is a proposal. Nullable source `updated_at` conflicts with required destination timestamps in several models and needs an approved preservation policy.
- M3 validates fingerprinted manual resolutions and designs deterministic plans with durable identity tracking. This metadata requires separate approval for any additive schema or grant changes.
- M4 verifies the original attachments locally. M5 stages then publishes files without overwrite, coordinates transactional writes and counters with the app, and consults committed migration state during recovery. M6 rehearses against disposable databases and validates idempotency, concurrency and crash recovery. M7 requires final plan and backup approval.

Database transaction semantics are documented in the [MariaDB consistent snapshot reference](https://mariadb.com/docs/server/ha-and-performance/standard-replication/enhancements-for-start-transaction-with-consistent-snapshot) and the [PostgreSQL transaction mode reference](https://www.postgresql.org/docs/15/sql-set-transaction.html).

## M2 source audit

Reuse the M1 connector, scope classification, and private report directory. Extract only the business values and supporting references needed for validation within the same MariaDB read transaction. Add `pnpm run migration audit` with an optional `--as-of YYYY-MM-DD` argument for reproducible license expiry counts. This command requires the source settings only.

```powershell
pnpm run migration audit --as-of 2026-12-02
```

The audit defaults to the current Asia/Manila calendar day. An expiry more than 20 years beyond the audit year is flagged for document review. Expired licenses are counted without changing driver status. Historical workflow chronology compares the recorded calendar days, while timestamp timezone conversion remains a mapping decision.

The command saves `audit.json` with the scoped inventory, supporting entity counts, status pairs, highest parsed sequences by year and exact decimal totals. It updates `anomalies.json` and `anomaly-summary.md` with the same run timestamp and an audit label. Exit code `1` means the completed audit has blockers or the source schema is incompatible. `2` covers invalid configuration or arguments, and `3` covers failed queries or reporting. Review the run timestamp to distinguish a report from a prior run.

Validate field constraints, normalized identities, supporting references, compliance dates and overlaps, historical job-order workflows, and financial totals. Read the stored generated line total and compare it against the independently rounded multiplication and the parent totals with exact decimals. Keep historical discrepancies that the database can represent visible as warnings. Mark issues requiring evidence or blocking target constraints separately. Report source IDs and aggregate metrics without personal data or credentials. Attachment content verification and destination matching remain later milestones.

Synthetic Vitest cases cover scope, periods, job-order chronology, financial reconciliation and source-only configuration. Offline dump checks reproduce 51 missing complaints, 18 completed orders without a completion actor, the two in-progress/pending conflicts, no duplicate order numbers or line numbers, no orphaned materials or receipts, and highest sequence 66 for 2026. The same review found 10 expired licenses on December 2, 2026 and one suspicious future expiry. Arithmetic on the dump values found no material or order total mismatches. The live audit checks MariaDB's generated totals separately.

The offline check also found no active compliance overlaps or invalid coverage ranges. Five insurance and two registration records lack even a usable current-reference candidate. Every historical reference still needs document or approved resolution evidence.

## M3 resolution intake

`resolve` reruns the source audit against the read-only MariaDB snapshot. It creates a private template for findings requiring a decision. Each entry identifies the table, legacy ID, anomaly and field, and binds decisions to a fingerprint of the complete source row. Compliance reference decisions also depend on that vehicle's legacy company detail rows. Reports contain legacy IDs and hashes. They do not copy raw source records or approved replacement values into the validation report.

The template leaves decisions pending. An approval requires a verified replacement value, a reason, an evidence reference, an approver and an approval timestamp. The checker rejects mismatched fingerprints, duplicate entries and decisions whose findings are absent. A structurally valid approval is input to the mapping and plan stages. Those stages must verify that the decision actually satisfies target relationships and workflow constraints before it can clear a blocker.

For an approved insurance or registration reference number, use `sha256:<document checksum>` as the evidence reference. The planner clears that reference finding once it verifies both the source fingerprint and the evidence file checksum. Other findings on the record still apply. Reference values stay in the private resolution input.

Run `pnpm run migration resolve --as-of 2026-12-02` from `backend/` with the legacy reader settings loaded. Copy `reports/resolutions-template.json` to the private `resolutions/resolutions.json` when starting review. Keep `sourceTable`, `legacyId`, `code`, `field` and `sourceFingerprint` intact. Set `status` to `APPROVED` only after recording `approvedValue`, `reason`, `evidenceReference`, `approvedBy`, and `approvedAt` as an ISO timestamp with an offset. Use private file permissions on POSIX. Rerunning `resolve` refreshes the template and `reports/resolution-validation.json`. The approved input stays in place. Exit code `1` indicates pending decisions or validation issues.

Docs impact: this spec records the CLI and its validation rules. No application schema, API or deployment changes are part of resolution intake.

## Read-only attachment audit

Run `pnpm run migration audit-files` with the legacy reader settings. It uses `source/uploads` under `MIGRATION_WORKSPACE` by default. `LEGACY_UPLOAD_ROOT` can point to a different real directory inside that workspace. The auditor checks exact basenames across the upload tree. Multiple matches remain blocked. It skips links and redirected paths, applies the application upload constraints, checks receipt metadata against observed MIME and size, and records SHA-256 checksums in `reports/file-audit.json`. The PDF check covers the file signature and end marker. It does not read policy numbers or validate page contents. Source files outside the scoped set remain available for future work.

The attached batch contains 427 files. The live audit found exact matches passing upload checks for 200 of 222 scoped references. The remaining references include four license sides, three insurance documents, five registration documents and ten receipts. Checksums identified eight groups of identical contents across distinct file paths. Identity and applicability still need document review. No files were staged or published.

## M3 migration plan review

The read-only `plan` command produces a deterministic `reports/migration-plan.json` from the current MariaDB snapshot, private resolution file, local attachment audit and optional explicitly configured PostgreSQL destination. Review the source dispositions and fingerprints, attachment checksums, reconciliation totals and counter floors. A missing target produces a blocked review plan so source work can continue. A configured target is inspected in a read-only transaction. Natural-key matches report differing field names for the compared values: vehicle brand, model and top-load flag; driver name, contact, birthdate, license type and dates, and active state; and job-order vehicle and driver links and costs. Each match also fingerprints its selected destination snapshot. A company-vehicle match to a personal vehicle and a job-order relationship mismatch are blocked. Approving the exact plan fingerprint approves reusing safe target UUIDs while preserving their values. Execution checks matched snapshots again under table locks and stops if they changed. Sequence collisions remain blocked. Children of matched parents remain blocked where this loader cannot prove that relationships, compliance periods, attachments, or job order totals can be merged safely. Approved input is validated structurally and remains subject to transformation and destination validation. The plan artifact alone does not authorize a load.

```powershell
pnpm run migration plan --as-of 2026-12-02
```

Within a fixed audit day, identical inputs produce identical plan bytes and a stable plan fingerprint. Exit code `1` means the plan has blockers. A plan without blockers still needs review. The counter floor is computed as the largest of the current counter, the highest destination order sequence and the highest scoped source sequence for each year. Existing candidate parents keep their destination values. Their child records remain blocked pending relationship review.

`plan` and `audit-files` read optional private decisions in `resolutions/`. `driver-deferrals.json` identifies fingerprinted drivers to defer and their missing attachment slots. A driver linked to any in-scope job order cannot be deferred through this input. `compliance-deferrals.json` identifies individual periods deferred with their attachment references. Each period must still be in scope and match its saved source fingerprint. The default `UNKNOWN_VOID_ACTOR` applies to voided periods. An active period requires an explicit `REFERENCE_UNAVAILABLE` decision. `compliance-date-corrections.json` binds corrected dates and alternate filenames for voided periods to the original source record fingerprint and verified file SHA-256. The planner audits corrections in memory for included periods and records corrections reserved for deferred periods. Existing void attribution and reference-number requirements still apply when these records are brought over. The source audit continues to show the original snapshot values.

### Reviewed license dates and vehicle categories

The driver issue date is optional. The PostgreSQL migration allows null and retains the date ordering check for known issue dates. The planner verifies this column before preparing destination candidates.

The private `resolutions/reviewed-driver-and-vehicle-fields.json` records approved zero issue dates that can be stored as null and approved category labels. Each entry binds the legacy ID to a source fingerprint and evidence note. A zero date without this approval still needs review. Category entries use the existing `VEHICLE_CATEGORY` lookup type. A vehicle without company details still needs a verified company. The read-only planner records these decisions and leaves lookup creation to the authorized load.

The private `resolutions/second-pass-decisions.json` records reviewed driver date corrections, vehicle status mappings, job orders mapped to `FOR_APPROVAL`, and deferrals for company vehicles whose owner is unavailable. The planner checks each source fingerprint, audits the corrected driver dates, and includes dependent records in vehicle deferrals. Manual vehicle statuses carry approved migration notes. Unknown status dates stay null, and job order status mappings carry no new approval or submission events.

A later owner confirmation can replace a missing-company deferral with `RESTORE_COMPANY_DETAILS`. Supply the legacy company ID and exact name, and keep the fingerprinted category approval. The planner checks the company lookup against the source snapshot. The imported vehicle has blank optional company-detail fields where the snapshot has no detail row, and its status is derived from imported activity. The updated decisions produce a new plan fingerprint and need a fresh destination review. Preserve the prior plan and decisions for comparison with an already-loaded UI rehearsal.

## Disposable PostgreSQL rehearsal

The loader accepts a loopback target named `vms_migration_rehearsal` with schema `public`. Configure `MIGRATION_TARGET_DATABASE_URL` with the inspection reader and `MIGRATION_REHEARSAL_DATABASE_URL` with the separate local writer on the same PostgreSQL instance. Set `MIGRATION_ALLOW_WRITE=true` and explicitly set `LEGACY_TIMEZONE=Asia/Manila` for this rehearsal. The SQL dump lacks independent evidence of the legacy session timezone. The loader treats modern MariaDB DATETIME fields as Manila wall time and reads TIMESTAMP fields through a UTC session. Nullable source update timestamps use the source creation timestamp in required destination fields. The restricted source evidence report preserves the original timestamp values.

```bash
pnpm run migration rehearsal --dry-run --approve-plan FINGERPRINT --as-of 2026-12-02
pnpm run migration rehearsal --execute --approve-plan FINGERPRINT --as-of 2026-12-02
pnpm run migration rehearsal --verify --approve-plan FINGERPRINT --as-of 2026-12-02
```

Use the fingerprint from the reviewed plan for every command, including retries. Dry run rebuilds the plan and mappings and leaves the database and upload directories untouched. Execute creates the two tracking tables in the separate `vms_migration` schema of the disposable database, uses an advisory lock, and takes write-conflicting locks on the affected application tables for the import transaction. Natural-key matches reuse their reviewed UUIDs without updating destination fields; `id_map` records them as `MATCHED`. Matched destination snapshots and job order counter maxima must still agree with the plan under the write locks. The committed run retains each matched snapshot fingerprint and identity, and verification checks those original snapshots and `MATCHED` mappings again. The loader reconciles imported values, relationships, exact decimal totals, and counter floors before commit. Historical approval and receipt actors are copied as inactive viewers using only source names. The importer owns the mandatory creator or uploader links where the legacy record does not establish those roles. Historical requester IDs remain in the private evidence. No legacy password hashes, sessions, workflow events, stock movements, or notifications are imported.

Uploads use the app's category and UUID storage keys in private `rehearsal-uploads`. Each byte-for-byte copy is staged with a durable manifest. The loader publishes by hard link without replacing existing files and verifies their checksums. The workspace filesystem must support hard links. After an interrupted run, keep the staging directory and manifest. Retry the same approved fingerprint. The loader consults the committed tracking row, verifies committed data, and only resumes publication for an uncommitted run when existing files are proven to be links to its staging files. A conflicting file or manifest stops the run for investigation. The loader performs no destructive cleanup. Keep the source evidence, reconciliation and verification reports private.

This command is authorized only for the disposable rehearsal. Production still needs approved historical actor mappings, confirmed timezone semantics, the production grants and backup procedure, and separate execution authorization.

Docs impact: this spec describes the audit and test scope. The application contract and data model do not change.

## Change log

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-11 | Document reuse of destination records, exact-plan approval, snapshot checks, and remaining preservation and retry verification. |
