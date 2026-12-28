# External PostgreSQL deployment

> Status: Draft · Version 0.3 · Updated 2026-12-28 · Owner: DevOps

## Infrastructure and readiness

| Component | Operator-provided infrastructure |
|---|---|
| Ubuntu app host | `172.17.3.35`, Docker Compose and Caddy |
| Shared database | `172.17.3.183:5432`, PostgreSQL 15.14 on Windows |
| Staging | `ignition_staging`, `https://ignition-staging.myfi.com.ph`, approved staging SHA |
| Production | `ignition_prod`, `https://ignition.myfi.com.ph`, approved release tag and the image IDs tested on staging |

The repository at `ee8c21128f1365a96e741dc3fdf1834fce2df088` contains 20 migrations and originally required a PostgreSQL 17 service for both `api` and `migrate`. Both images already take separate runtime and migration URLs. External mode uses `docker-compose.yml`. The optional `docker-compose.postgres.yml` restores the bundled database, dependencies, and volume. Keep the project name and physical uploads mount for any existing installation.

TCP reachability and three successful image builds were reported by the operator. Authentication, TLS, history checksums, live schema, and attachment bytes still need operator verification. The corrected staging count of 26 matches the 25 application tables and Prisma history expected from the repository. Verify the actual definitions against the reference, including constraints and indexes. If the recorded migrations are the first 18, the remaining SQL creates two indexes on `checklists` and blocks writes to that table while it runs. Preserve any separately reviewed import tracking schema in the backup. Unexplained drift blocks the rollout.

## Mandatory staging gates

1. Confirm the Windows firewall and PostgreSQL authentication rules only permit the intended source and database/login pairs. Confirm the address seen by PostgreSQL for a Compose client and the server identity it reaches. Check the Docker subnet if it overlaps the database network. Use server certificate validation for both clients. The [template](../../deploy/.env.example) illustrates an IP endpoint. Match the certificate to that endpoint or use the approved private DNS name that matches it. If a private CA is used, mount it read-only on `api` and `migrate` in an operator override. Use `sslrootcert` with node-postgres and `sslcert` with the Prisma migration connector. Verify both with the approved images and CA. Keep secrets in mode-0600 configuration and percent-encode URL passwords. Use PostgreSQL client service definitions and a password file for operator tooling. [PostgreSQL authentication rules](https://www.postgresql.org/docs/15/auth-pg-hba-conf.html), [Prisma TLS configuration](https://www.prisma.io/postgres/ssl-connection-error).
2. Confirm Caddy owns the intended HTTPS listener and that starting this project can bind 80/443. If a shared Caddy already owns them, start only `api` and `web` and configure that Caddy with a separate site block for the staging domain. A host Caddy can use an operator Compose override mapping the staging API and web ports to unique `127.0.0.1` ports. A containerized Caddy needs private network routes with distinct aliases per environment. Preserve the checked-in path routing and verify the proxy hop count. Use the same private upstream arrangement for both environments if they share this host.
3. Stop staging writers for the maintenance window. Run the read-only preflight, reconcile attachments, and capture a matching database and storage backup before running the reviewed remediation. Verify restricted and migration logins independently. A healthy API proves database connectivity and storage readiness. Signed-in smoke tests and attachment reconciliation prove access to real tables and existing bytes.

### Database preflight and remediation

Build a reference on an isolated PostgreSQL 15 instance using the first 18 directories from the approved revision and Prisma `migrate deploy` against an empty disposable database. Make `vms_app` a `NOLOGIN` role there before replay, and ensure `btree_gist` is available. A separate full reference applies all 20 migrations. Leave both original migration SQL and live history intact. Use separate libpq service entries for staging and the isolated references. Use an existing approved DBA or backup login that can read migration history and take `ACCESS SHARE` locks on the `public` tables for a schema-only dump. The preflight uses read-only transactions. Use the same PostgreSQL client for the reference and target dumps.

```bash
PGSERVICE=ignition-staging-preflight REFERENCE_PGSERVICE=ignition-reference-18 \
  bash deploy/postgres/preflight.sh 18
```

The script checks the exact applied prefix and SHA-256 checksums from `HEAD`, accepting the Windows line-ending variant Prisma supports. It reports the server identity, extension, roles, membership, ownership, default ACLs, and effective access. It compares `public` schema definitions, including indexes and constraints, to the reference. Review the inventory for unexpected objects in other schemas, any runtime ownership or elevated role, and any unexpected grants. This report does not exercise HBA or compare attachment bytes. Check extensions and effective ACLs separately from the DDL diff. Stop on checksum or schema drift and investigate the provenance. [Prisma checksum implementation](https://github.com/prisma/prisma-engines/blob/main/schema-engine/connectors/schema-connector/src/checksum.rs), [Prisma migrate deploy behavior](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production).

After the preflight and verified backup, a DBA reviews and runs the staging-only transaction below. It transfers the reviewed tables and application sequences to `ignition_owner`, gives `ignition_app` the exact historical effective table and sequence privileges, and ensures a safe `vms_app` migration grant target exists. The runtime role receives grants directly. It can read and append audit rows, has no access to Prisma history, and has no audit UPDATE, DELETE, or TRUNCATE. Review existing enum and extension ownership independently before any later migration that changes those objects. The transaction aborts on unexpected effective grants to the runtime role or an unexpected owner for a reviewed table or sequence. It leaves data and history untouched. A new migration that grants privileges to `vms_app` needs a review of the matching environment-specific runtime grants.

```bash
PGSERVICE=ignition-staging-dba psql -X -w -v apply_staging=on \
  -f deploy/postgres/remediate-staging.sql
```

### Shared-cluster credentials

`ignition_app` is the proposed staging-only runtime login, subject to DBA confirmation that it is unused by production or other apps. `vms_app` is cluster-wide and reserved as a `NOLOGIN` historical grant target without members. A different password using the same login still represents the same role. The reported common database owner means a staging migration credential could otherwise control production. Before staging, the DBA must verify that this login cannot authenticate to production from the application host. Use database/login-specific `hostssl` rules with SCRAM and explicit denies ahead of overlapping rules, after reviewing existing clients. `PUBLIC` commonly supplies `CONNECT`, so removing a direct grant alone is insufficient. Check effective database privileges and test allowed and denied connection pairs through the actual application network. On Windows, HBA edits affect subsequent connections immediately. [PostgreSQL database privileges](https://www.postgresql.org/docs/15/ddl-priv.html), [PostgreSQL role membership](https://www.postgresql.org/docs/15/role-membership.html), [Windows HBA behavior](https://www.postgresql.org/docs/15/auth-pg-hba-conf.html).

Before promoting to production, provision distinct production runtime, migrator/owner, and backup credentials. Use a separately reviewed DBA change to assign production ownership and mirror the historical table and sequence grants directly to the production runtime login. Verify append-only audit access and deny Prisma history access. Scope `CONNECT` grants and firewall/HBA rules, and verify denies in both directions for both app and migration credentials. Keep project names, storage, SMTP, and backups environment-specific. Preserve the DBA/admin connection paths. A PostgreSQL patch upgrade, certificate rotation drill, and automated restore drill can be scheduled independently of staging readiness.

From the staging database, the DBA can inspect both databases' effective CONNECT grants without logging into production. The reported shared owner will still have owner rights in production until ownership is separated. Before staging, confirm that effective HBA rules deny that owner access to production from the application network, including any broader rules that could match first. Use valid staging credentials for the negative connection probes so a wrong password or broken TLS cannot be mistaken for isolation.

```bash
PGSERVICE=ignition-staging-dba psql -X -w -v ON_ERROR_STOP=1 <<'SQL'
BEGIN READ ONLY;
SELECT d.datname, a.grantee = 0 AS public_connect
FROM pg_database d
CROSS JOIN LATERAL aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
WHERE d.datname IN ('ignition_staging', 'ignition_prod')
  AND a.grantee = 0 AND a.privilege_type = 'CONNECT';
SELECT r.rolname, d.datname, has_database_privilege(r.oid, d.oid, 'CONNECT') AS can_connect_by_acl
FROM pg_roles r CROSS JOIN pg_database d
WHERE r.rolname IN ('ignition_app', 'ignition_owner', 'vms_app', 'ignition_staging_backup')
  AND d.datname IN ('ignition_staging', 'ignition_prod')
ORDER BY 1, 2;
SELECT line_number, type, database, user_name, address, auth_method, error
FROM pg_hba_file_rules ORDER BY line_number;
COMMIT;
SQL
```

### Reconcile attachments

1. Record the actual existing `api` container mounts or active MinIO bucket and prefix. Resolve older Compose project names and named volumes. Keep the physical source and its access controls. An empty, writable volume can pass readiness while serving none of the historical files.
2. During the write freeze, export a private inventory from `files` with `id`, `storage_key`, `thumbnail_key`, and `size_bytes`. Compare **every** original and non-null thumbnail to the source, the approved legacy manifest where available, and the destination. Check presence, size for originals, and SHA-256. Keep keys and file IDs intact. Report missing, corrupt, and extra objects without printing personal filenames in shared logs. Locate missing objects in approved source backups. Pause cutover until the operator reviews any unresolved references.
3. Keep filesystem storage if the current volume is complete. If MinIO is already the verified source, configure the same private bucket or prefix in Compose. For an approved filesystem-to-MinIO cutover, use the existing `uploads:copy-to-s3` command and an inventory reconciled to the current database. The script verifies hashes and refuses conflicting bytes. Check the private bucket policy and verify an authorized download, thumbnail, and a denied download. Preserve the source and capture new writes before changing drivers during rollback. [MinIO cutover ADR](../adr/0011-minio-upload-storage.md).

## Deploy the approved staging commit

Operator commands from the existing staging checkout. Use the approved staging SHA that includes this external Compose support and the image tag associated with verified builds. Keep the existing project name and checked storage mount. Set the staging `DOMAIN`, `APP_ORIGIN`, and external database URLs in the private `.env` using the deployment template. Run the checks below before stopping writers. Use `up ... api web` in the shared-Caddy topology with the previously validated operator override.

### Prepare the checkout

These commands update the local deployment checkout. Preserve a record of the running image IDs and storage mounts before switching.

```bash
set -euo pipefail
read -r -p 'Approved staging SHA: ' staging_sha
read -r -p 'Verified candidate image tag: ' IMAGE_TAG
export IMAGE_TAG
git fetch origin staging
[[ $staging_sha =~ ^[0-9a-f]{40}$ ]]
git merge-base --is-ancestor "$staging_sha" origin/staging
git switch --detach "$staging_sha"
export COMPOSE_FILE=docker-compose.yml
# Append any approved private Caddy or CA override paths to COMPOSE_FILE, using ':'.
# Backup, startup, and rollback must all use this file selection.
compose=(docker compose)
```

### Read-only verification

```bash
"${compose[@]}" --profile tools config --quiet
"${compose[@]}" --profile tools config --services
docker image inspect --format '{{.Id}} {{json .RepoDigests}}' \
  "ignition-api:$IMAGE_TAG" "ignition-web:$IMAGE_TAG" "ignition-migrate:$IMAGE_TAG"
PGSERVICE=ignition-staging-preflight REFERENCE_PGSERVICE=ignition-reference-18 \
  bash deploy/postgres/preflight.sh 18
```

Record the previous running image IDs, Compose configuration, project mount, and database endpoint. The service list should have `api`, `web`, `caddy`, and `migrate` with no `postgres`. Retain the existing image IDs if source provenance confirms equivalence. The API and migration images receive connection settings at runtime, and the existing web image can be reused when it was built with `NEXT_PUBLIC_API_URL=/api/v1`. Compare the image source commits and migration tree to the approved candidate. For changed or unverified images, choose a new `IMAGE_TAG` and run `"${compose[@]}" --profile tools build api web migrate` before the image inspection. Compare migration bytes in the candidate image using `docker run --rm --entrypoint sh "ignition-migrate:$IMAGE_TAG" -ec 'sha256sum prisma/migrations/*/migration.sql'`.

Test the two exact image clients with a trusted CA and the configured server name. Each must also fail with an untrusted CA or a hostname mismatch in an isolated test. A successful libpq probe or a TLS-enabled session alone cannot establish that the application and migration clients verify certificates.

The following probes create temporary containers and issue read-only database requests. For Prisma, review the output since `migrate status` can exit nonzero when the two expected migrations are pending.

```bash
"${compose[@]}" run --rm --no-deps --no-build -T --entrypoint node api --input-type=module -e '
  import pg from "pg";
  const client = new pg.Client({connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000});
  await client.connect();
  try {
    const {rows: [row]} = await client.query("SELECT current_database() AS db, current_user AS role, ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()");
    if (row?.db !== "ignition_staging" || row.role !== "ignition_app" || !row.ssl) process.exitCode = 1;
    console.log(row);
  } finally {
    await client.end();
  }
'
"${compose[@]}" run --rm --no-deps --no-build -T migrate pnpm exec prisma migrate status
```

### Maintenance window and changes

Stop all writers, repeat the read-only preflight, reconcile storage, and take the coordinated backup below while writes remain paused. Run the DBA command only after the backup and its restore path are verified. The remediation can be rerun while the database is at the reviewed 18-migration baseline. After migration 19 or 20 it deliberately refuses to run.

```bash
"${compose[@]}" stop api
PGSERVICE=ignition-staging-preflight REFERENCE_PGSERVICE=ignition-reference-18 \
  bash deploy/postgres/preflight.sh 18
```

After attachment reconciliation and backup verification, run the following. The existing staging database already has users.

```bash
PGSERVICE=ignition-staging-dba psql -X -w -v apply_staging=on \
  -f deploy/postgres/remediate-staging.sql
"${compose[@]}" run --rm --no-deps migrate
PGSERVICE=ignition-staging-preflight REFERENCE_PGSERVICE=ignition-reference-20 \
  bash deploy/postgres/preflight.sh 20
"${compose[@]}" up -d --no-build --wait --wait-timeout 180
"${compose[@]}" ps
```

### Verify the rollout

Run the HTTPS probes before reopening access. Then follow the signed-in and attachment checks below. Sign-in and the synthetic upload create test records.

```bash
for route in /healthz /api/health/live /api/health/ready; do
  curl --fail --silent --show-error --max-time 10 "https://ignition-staging.myfi.com.ph$route"
  printf '\n'
done
```

Persist `IMAGE_TAG` and the same Compose file selection for later operator commands. For production, use the approved release tag and promote the staging-tested image IDs or immutable registry digests. Use the production hostname, database, and credentials. Repeat backup, migration preflight, and smoke checks. For an approved initial deployment to an empty production database, follow the [first Admin setup](deploy.md#3-prepare-images-migrate-seed-and-start) after applying the migrations and production runtime grants. The staging remediation has an explicit database-name guard and is for staging only.

## Backup and restore

For the nightly production backup with MinIO, follow [backup and restore §1](backup-restore.md#1-set-up-nightly-backups). It runs without stopping the API.

For filesystem storage, freeze API writes and cleanup, keep the same uploads mount, and run from the approved checkout. Use a PostgreSQL 15 client on Ubuntu (or a newer supported dump client with its matching `pg_restore`). The named libpq service should use the staging-only backup login, `dbname=ignition_staging`, and certificate validation. It needs read access to all application and import tracking data, migration history, and sequences. Verify the explicit connection target first. Keep stage and production backup directories, credentials, and encrypted rclone paths separate. [PostgreSQL pg_dump requirements](https://www.postgresql.org/docs/15/app-pgdump.html).

Example entry in the operator's private `~/.pg_service.conf`. Use the actual login and the certificate-matching host or IP. Keep passwords in the operator's mode-0600 `~/.pgpass`. [PostgreSQL service files](https://www.postgresql.org/docs/15/libpq-pgservice.html).

```ini
[ignition-staging-backup]
host=172.17.3.183
port=5432
dbname=ignition_staging
user=ignition_staging_backup
sslmode=verify-full
sslrootcert=/path/to/database-ca.pem
```

```bash
PGSERVICE=ignition-staging-backup psql -X -w -Atc 'SELECT current_database(), inet_server_addr(), current_user'
BACKUP_PGSERVICE=ignition-staging-backup BACKUP_DIR="$HOME/ignition-staging-backups" \
  BACKUP_REMOTE=ignition-offsite:staging deploy/backup.sh
```

For MinIO, set `BACKUP_UPLOADS_SOURCE` as in [backup and restore §1.3](backup-restore.md#13-connect-to-minio). The script archives the files with the dump and stops if a file in the database is missing. Before a migration or remediation, also stop writes and cleanup during the backup. For either driver, verify the off-site set and restore into an isolated database on a scratch cluster and an independent volume or bucket/prefix. Provision only the roles required by the archive ACLs, including legacy owner/grant roles where present. Use fresh passwords, a scratch hostname, and disabled outbound email. Restore the full dump with `PGSERVICE=ignition-scratch-restore pg_restore -w --exit-on-error --single-transaction ignition-STAMP.dump`. Verify that the restore service targets the scratch database before issuing the command. Restore matching bytes, compare counts and audit restrictions, and exercise downloads before considering the backup usable. See [backup retention and drills](backup-restore.md).

For filesystem archives, use the [uploads restore command](backup-restore.md#24-restore-the-uploads) with the isolated Compose project. MinIO archives use the same layout, so a scratch stack can restore them into its uploads volume with `FILE_STORAGE_DRIVER=filesystem`.

## Verify or roll back

- [ ] Three HTTPS probes return 200 with `status: ok`. Caddy serves the expected certificate and routes the web and API under one origin.
- [ ] Admin can sign in and see existing records. Compare users, vehicles, drivers, job orders, compliance periods, and file counts to the pre-change snapshot. Verify an authorized existing attachment and thumbnail, a denied attachment, and a synthetic upload that persists after API recreation. Record any intentional test writes.
- [ ] Migration preflight reports 20 applied with the expected checksums. Confirm the API login can read and append audit rows and cannot update, delete, truncate, or read migration history. Capture the identity and image IDs in the deployment record.
- [ ] For a compatible app rollback, stop writes, keep the external database and uploads configuration, restart with the previous verified image IDs through the external-aware Compose file, and repeat the probes. Confirm compatibility against the new schema first. Reusing the earlier Compose revision would restore its bundled database dependency.
- [ ] For a database or storage rollback, keep writes paused, preserve the failed database and storage, and restore the verified pre-deploy pair into isolated targets. Validate against the previous images and account for writes since the backup before switching service endpoints. Avoid changing Prisma history to make a failed migration look applied.

For an image rollback, keep the candidate's external Compose files and the recorded staging project, database, and storage settings. For shared Caddy, append `api web` to the `up` command as during deployment.

```bash
"${compose[@]}" stop api
# Verify the previous images are compatible with the current schema before continuing.
read -r -p 'Previous verified image tag: ' IMAGE_TAG
export IMAGE_TAG
"${compose[@]}" up -d --no-build --wait --wait-timeout 180
```

## Rehearsal results

On 2026-12-11, a disposable Windows PostgreSQL 15.14 cluster on loopback applied all 20 migrations with Prisma 7.10.1 using a non-superuser database owner. A separate fixture recreated the reported staging conditions with the first 18 migrations, `postgres`-owned tables, a restricted login without data grants, a missing `vms_app` role, and a synthetic user. The 18-migration preflight matched, remediation committed, the owner applied the remaining two migrations, and the next deploy reported no pending migrations. The 20-migration preflight matched the fresh reference. A mismatched migration prefix, a reference schema with an extra table, and remediation against a different database were rejected.

The runtime SQL test confirmed the synthetic user survived and `ignition_app` could append and read audit rows but could not update or delete them. The test also confirmed the restrictions on audit truncation, schema creation, and history reads, and access to both application sequences. A custom-format dump restored into a fresh scratch database with the synthetic user, 20 migration records, and append-only audit privileges intact.

All 26 backend API test files passed, with 381 tests passing and one Mailpit integration test skipped. Compose 2.40.3 rendered both external and bundled configurations and passed `bash deploy/test-compose.sh`. Docker service startup, the off-site backup transport, shared-server authentication and TLS, and the existing attachment bytes still need operator verification.

## Change log

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-15 | Record the external PostgreSQL preflight, least-privilege remediation, attachment reconciliation, backup, verification, and rollback procedures (#211). |
| 0.3 | 2026-12-28 | Back up MinIO uploads with `BACKUP_UPLOADS_SOURCE`, following the backup and restore runbook (#59). |
