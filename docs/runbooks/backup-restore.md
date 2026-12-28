# Back up and restore Ignition

> Status: Draft · Version 0.4 · Updated 2026-12-28 · Owner: DevOps

Meets NFR-06: daily database and file backups kept 30 days, at most 24 hours of data lost (RPO), and at most 4 hours to restore (RTO). The design is in [ADR-0009](../adr/0009-offsite-backups-rclone.md), [ADR-0016](../adr/0016-r2-backups-of-minio-uploads.md), and [tech design §9](../tech-design.md#9-non-functional-requirements).

Production runs on the Ubuntu app host, with the database on the shared Windows PostgreSQL 15 server and the uploads in MinIO. The nightly job runs on the app host, reads both over the network, and sends an encrypted copy to Cloudflare R2. The API keeps running.

| Setup | Settings | Before the backup |
|---|---|---|
| External PostgreSQL and MinIO (production, staging) | `BACKUP_PGSERVICE` and `BACKUP_UPLOADS_SOURCE` | Nothing to stop |
| Docker PostgreSQL and uploads volume | Neither | Pause attachment writes and cleanup, because the script can't detect a file deleted between the dump and the archive |

| What | Where | Kept |
|---|---|---|
| `ignition-{stamp}.dump` | PostgreSQL custom-format dump | 7 days on the server, 30 days off-site |
| `ignition-{stamp}-uploads.tar` | Uploads from MinIO or the Docker volume, stored under their storage keys | Same |
| `ignition-{stamp}.sha256` | Checksums of both | Same |

`{stamp}` is the UTC start time, e.g. `20261209T180000Z`. The backups hold driver personal data (RA 10173): they leave the server only encrypted, and only the deploy operator can read them.

## 1. Set up nightly backups

Do this once per environment, as the deploy operator on the Ubuntu app host. The examples are for production. Replace the placeholders on the server only, and never commit real endpoints, keys, or passwords.

### 1.1 Create the database backup login

The database administrator runs this on the shared PostgreSQL server, then sets the password with `\password ignition_prod_backup` in `psql` so it isn't written to a script or log. The login can read data but can't change it.

```sql
CREATE ROLE ignition_prod_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 2;
GRANT CONNECT ON DATABASE ignition_prod TO ignition_prod_backup;
GRANT pg_read_all_data TO ignition_prod_backup;
ALTER ROLE ignition_prod_backup SET default_transaction_read_only = on;
```

`pg_read_all_data` applies to every database on the server. Limit the login to one database and one host in `pg_hba.conf`, above any broader rule, then reload the configuration:

```text
hostssl  ignition_prod  ignition_prod_backup  172.17.3.35/32  scram-sha-256
host     all            ignition_prod_backup  all             reject
```

On the app host, install the PostgreSQL 15 client (`pg_dump --version`), the same major version as the server. PostgreSQL 15 can't restore a dump made by a newer `pg_dump`. Add an `[ignition-prod-backup]` entry to `~/.pg_service.conf` like the [staging example](external-postgres.md#backup-and-restore), and the password to `~/.pgpass`. Set mode 0600 on both files. Then check the connection:

```bash
PGSERVICE=ignition-prod-backup psql -X -w -Atc 'SELECT current_database(), current_user, version()'
```

### 1.2 Create the R2 remotes

1. In Cloudflare, create a private R2 bucket used only for these backups. Leave public access off.
2. Create an R2 API token with **Object Read & Write** on that bucket only.
3. Install rclone from the [official install script or a release package](https://rclone.org/install/). Run `rclone config` and create `ignition-store`: type `s3`, provider `Cloudflare`, the token's key pair, the endpoint `https://{account-id}.r2.cloudflarestorage.com`, and `acl = private`. Set `no_check_bucket = true`, which [Cloudflare requires](https://developers.cloudflare.com/r2/examples/rclone/) for object-level tokens.
4. Create a `crypt` remote named `ignition-offsite` over `ignition-store:{backup-bucket}`. Let rclone generate both passwords. Store them in the team's credential store now: without them, nobody can read the backups.
5. Restrict the config: `chmod 600 ~/.config/rclone/rclone.conf`.
6. Check it with `rclone lsd ignition-offsite:` (an empty listing is fine).
7. After the first backup and restore drill pass, add an [R2 bucket lock rule](https://developers.cloudflare.com/r2/buckets/bucket-locks/) for the whole bucket with a 29-day retention period. A compromised server then can't delete or overwrite recent backups. Keep it below 30 days, or the nightly cleanup fails.

The destination used below is `ignition-offsite:production`.

### 1.3 Connect to MinIO

1. Ask the MinIO administrator for a key used only for backups, with `s3:ListBucket` on the environment's bucket and `s3:GetObject` on its files.
2. Check the storage settings the running API uses. This prints no secrets:

   ```bash
   docker compose exec -T api sh -c 'echo "driver=$FILE_STORAGE_DRIVER endpoint=$S3_ENDPOINT bucket=$S3_BUCKET prefix=$S3_PREFIX"'
   ```

3. With `rclone config`, create `ignition-minio`: type `s3`, provider `Minio`, the backup key, and the endpoint.
4. Set the source to `ignition-minio:{bucket}`, or `ignition-minio:{bucket}/{prefix}` if `prefix` isn't empty. Check access and size:

   ```bash
   ca=/opt/minio/certs/minio-internal/public.crt
   rclone lsf --ca-cert "$ca" ignition-minio:BUCKET
   rclone size --ca-cert "$ca" ignition-minio:BUCKET
   ```

   Expect folders such as `LICENSE_IMAGE/`. If you see an environment folder instead, add it to the source.
5. If the host can't reach the endpoint, MinIO is probably only reachable inside the `minio_default` Docker network. Ask the MinIO administrator to publish its S3 port on `127.0.0.1` only, then map the name in the certificate to `127.0.0.1` in `/etc/hosts`. Never turn off certificate checks.

The app host needs free space for about 9 times the database dump plus uploads: 7 daily sets and a working copy. R2 holds about 30 sets.

### 1.4 Add the backup monitor

In Uptime Kuma, add a **Push** monitor named `Ignition {environment} backup` with a heartbeat interval of 25 hours and alerts to the team channel. Copy its push URL. If the script fails or doesn't run, no ping arrives and the monitor alerts ([incidents](incidents.md#backup-missed)).

### 1.5 Run once by hand

From the deployment checkout:

```bash
cd /srv/ignition   # the deployment checkout
export BACKUP_PGSERVICE=ignition-prod-backup
export BACKUP_UPLOADS_SOURCE=ignition-minio:BUCKET
export BACKUP_UPLOADS_CA_CERT=/opt/minio/certs/minio-internal/public.crt
export BACKUP_REMOTE=ignition-offsite:production
time deploy/backup.sh
ls -l ~/ignition-backups
rclone ls ignition-offsite:production
```

Expect three files locally and off-site, and `backup {stamp} done` at the end of the output. If the off-site copy fails, it can leave an incomplete set at the destination. Use the three files from one stamp and verify the checksums before restoring.

### 1.6 Schedule it

Save the settings in `~/ignition-backup.env` with mode 0600, one `export NAME=value` per line: the four from §1.5 and `BACKUP_PING_URL` with the push URL. Then run `crontab -e` as the deploy operator. Check the server time zone with `timedatectl`. The line below assumes UTC, where 18:00 is 02:00 in Manila; adjust the hour if it isn't UTC.

```cron
0 18 * * * cd /srv/ignition && . "$HOME/ignition-backup.env" && deploy/backup.sh >> "$HOME/ignition-backup.log" 2>&1
```

The backup must finish before the app's cleanup of unused uploads at 03:30 Manila. The next morning, check the log and that the monitor is green.

| Setting | Meaning |
|---|---|
| `BACKUP_REMOTE` | Required. rclone destination |
| `BACKUP_DIR` | Local folder, default `$HOME/ignition-backups` |
| `BACKUP_PGSERVICE` | Set for external PostgreSQL. Named libpq connection for the environment's backup login |
| `BACKUP_UPLOADS_SOURCE` | Set for MinIO. rclone path of the environment's bucket or prefix |
| `BACKUP_UPLOADS_CA_CERT` | Optional CA certificate, used only for the MinIO connection |
| `BACKUP_PING_URL` | Optional Uptime Kuma push URL, called only after a successful run |

If the disk passes 80 %, see [incidents](incidents.md#disk-full).

## 2. Restore

Use this for a real recovery and for the drill. Restore into a fresh stack, never over the live volumes: keep the damaged ones for diagnosis. Note the start time; RTO is measured from here.

### 2.1 Prepare the target

1. A separate host prepared like [deploy §1](deploy.md#1-provision-the-host): Docker, the checkout, and rclone with the `ignition-offsite` remote (copy the passwords from the credential store, not from the old server). For a drill, use a separate R2 token with **Object Read only**, and revoke it afterwards.
2. Check out the release that made the backup (the deployed SHA recorded with the release), and make its images available as in [deploy §3](deploy.md#3-prepare-images-migrate-seed-and-start). Set `IMAGE_TAG`.
3. Create `.env` from `deploy/.env.example`:
   - A new `COMPOSE_PROJECT_NAME` (e.g. `ignition-restore`), so new, empty volumes are created.
   - `COMPOSE_FILE=docker-compose.yml:docker-compose.postgres.yml:docker-compose.restore.yml` and both database URLs at `postgres:5432`. Don't add the production or staging Compose files: they connect to MinIO.
   - `FILE_STORAGE_DRIVER=filesystem`, with no `S3_*` values.
   - `POSTGRES_USER` set to the login that owns the production tables, and the same `POSTGRES_DB`. New passwords are fine.
   - Set `MIGRATION_DATABASE_URL` for that owner. When restoring with the current Compose initialization script, set `DATABASE_URL` to the new `ignition_app` login using `POSTGRES_APP_PASSWORD`. A legacy stack may use `vms_app` as its login. Fresh initialization makes it a grant role with no login, and `ignition_app` inherits those grants.
   - For a drill, leave `MAIL_TRANSPORT` empty so no email is sent, and use a scratch `DOMAIN` and `APP_ORIGIN` on a host where Caddy can bind its published ports.
4. Create `docker-compose.restore.yml` in the checkout, to match production's PostgreSQL version. Don't commit it:

   ```yaml
   services:
     postgres:
       image: postgres:15
   ```

### 2.2 Fetch and check the backup

```bash
umask 077
mkdir -p ~/ignition-restore && cd ~/ignition-restore
rclone lsl ignition-offsite:production        # pick the newest stamp before the incident
stamp=20261209T180000Z
rclone copy ignition-offsite:production . --include "ignition-$stamp*"
sha256sum -c "ignition-$stamp.sha256"
cd /srv/ignition
```

Stop if a checksum fails, and try the previous stamp.

### 2.3 Restore the database

Start PostgreSQL alone. On its empty volume the init script creates the `vms_app` and `ignition_app` roles that the dump's grants need. Restore before anything runs `migrate`.

```bash
docker compose up -d --wait postgres
docker compose exec -T postgres pg_restore --schema-only --file=- \
  < ~/ignition-restore/ignition-$stamp.dump \
  | grep -E '^(ALTER .* OWNER TO|ALTER DEFAULT PRIVILEGES|GRANT|REVOKE) ' \
  | grep -oE '(OWNER TO|FOR ROLE|TO|FROM) "?[A-Za-z0-9_]+"?' | awk '{print $NF}' | sort -u
```

This lists the roles the dump needs. `PUBLIC`, `vms_app`, `ignition_app`, and your `POSTGRES_USER` already exist. Create each other role without a login, or the restore stops:

```bash
docker compose exec -T postgres sh -ec \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "CREATE ROLE ROLE_NAME NOLOGIN"'
```

Then restore:

```bash
docker compose exec -T postgres sh -ec \
  'pg_restore --exit-on-error --single-transaction --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  < ~/ignition-restore/ignition-$stamp.dump
```

### 2.4 Restore the uploads

```bash
docker compose run --rm --no-deps -T --entrypoint tar api \
  -C /app/uploads -xf - < ~/ignition-restore/ignition-$stamp-uploads.tar
```

These commands restore into the Docker uploads volume, whichever storage the backup came from. For a real recovery into MinIO, extract the archive into an empty folder instead. Copy that folder to an empty bucket or prefix with a key that can write, then set the `S3_*` values:

```bash
mkdir ~/ignition-restore/files
tar -C ~/ignition-restore/files -xf ~/ignition-restore/ignition-$stamp-uploads.tar
rclone copy --ca-cert /path/to/minio-ca.crt ~/ignition-restore/files NEW_MINIO_REMOTE:BUCKET
```

### 2.5 Migrate and start

```bash
docker compose run --rm migrate          # expect: no pending migrations
docker compose up -d --no-build --wait --wait-timeout 180
docker compose ps
```

Don't run the seed: the restored database already has its users.

### 2.6 Verify

1. Health: run the checks in [deploy §4](deploy.md#4-verify-https-and-initial-access) against the restored origin.
2. Sign in as an Admin and open the Dashboard.
3. Files match the database: open a vehicle's registration document, a job order receipt, and a recent checklist odometer photo.
4. Record the counts and the newest activity, and check that the audit log is still append-only (`audit_update` and `audit_delete` must both be `f`):

   ```bash
   docker compose exec -T postgres sh -ec 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
   SELECT (SELECT count(*) FROM vehicles) AS vehicles,
          (SELECT count(*) FROM users) AS users,
          (SELECT count(*) FROM fuel_entries) AS fuel_entries,
          (SELECT count(*) FROM job_orders) AS job_orders,
          (SELECT count(*) FROM checklists) AS checklists,
          (SELECT count(*) FROM files) AS files,
          (SELECT max(created_at) FROM audit_logs) AS newest_audit;
   SELECT has_table_privilege('ignition_app', 'audit_logs', 'UPDATE') AS audit_update,
          has_table_privilege('ignition_app', 'audit_logs', 'DELETE') AS audit_delete;
   SQL
   ```

Data loss (RPO) is the time between `{stamp}` and the incident. Restore time (RTO) runs from the start of §2 until step 2 of §2.6 passes.

### 2.7 Switch over (real recovery only)

Point DNS or the reverse proxy at the restored stack, tell users which period of data must be re-entered (everything after `{stamp}`), and start nightly backups on the new host (§1). Keep the old volumes until the incident review is closed.

## 3. Restore drill

Production is live and no drill is recorded yet, so run the first one as soon as the first nightly backup succeeds. Then run it every 6 months and after any change to the backup script or the database version. Use a scratch server or VM that has no route to production. Delete the scratch stack, its volumes, and the downloaded files when done.

Use the newest production set from R2 and follow §2. It contains personal data (RA 10173): give the machine the same access controls as production, allow only the operators to sign in, and delete everything afterwards.

Checklist:

- [ ] Backup set picked from off-site storage, not copied from the server
- [ ] Checksums pass
- [ ] Database and uploads restored, `migrate` reports nothing pending
- [ ] Health checks pass and an Admin signs in
- [ ] Three attachments open: a license image, a receipt, and an odometer photo
- [ ] Counts and newest audit time recorded
- [ ] `ignition_app` has no UPDATE or DELETE on `audit_logs`
- [ ] Backup age at restore time at most 24 hours
- [ ] Total time at most 4 hours
- [ ] Scratch stack and files deleted

### Drill notes

| Date | Operator | Environment and stamp | Backup age | Restore time | Counts (vehicles / users / files) | Result and follow-ups |
|---|---|---|---|---|---|---|
| | | | | | | |

See also [deploy](deploy.md) and [incidents](incidents.md).

## Change log

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-11 | Document nightly off-site backups, restore drills, and incident response. See ADR-0009 (#59). |
| 0.3 | 2026-12-15 | Document the external PostgreSQL backup and restore procedure and the database connection for dedicated restores (#211). |
| 0.4 | 2026-12-28 | Add the nightly backup setup for external PostgreSQL, MinIO, and Cloudflare R2, the restore into PostgreSQL 15, and the drill on a separate machine. See ADR-0016 (#59). |
