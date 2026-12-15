# Back up and restore Ignition

> Status: Draft · Version 0.3 · Updated 2026-12-15 · Owner: DevOps

Meets NFR-06: daily database and file backups kept 30 days, at most 24 hours of data lost (RPO), and at most 4 hours to restore (RTO). The design is in [ADR-0009](../adr/0009-offsite-backups-rclone.md) and [tech design §9](../tech-design.md#9-non-functional-requirements).

These commands cover filesystem-backed uploads. Before relying on nightly backups for production, agree with the server owner on how to pause attachment writes and cleanup during capture or take a coordinated snapshot. The script dumps the database before archiving the live uploads volume. If a file is deleted between those steps, the dump can still reference it even when both archive checks pass. The [pre-deploy backup](deploy.md#2-back-up-an-existing-deployment) stops the API during capture. With MinIO, include the private bucket or environment prefix in the coordinated backup and drill.

For external PostgreSQL, follow [external backup and restore](external-postgres.md#backup-and-restore). The same retention and restore drill apply. The dedicated restore commands below use `COMPOSE_FILE=docker-compose.yml:docker-compose.postgres.yml` and database URLs at `postgres:5432` in their private root `.env`.

| What | Where | Kept |
|---|---|---|
| `ignition-{stamp}.dump` | PostgreSQL custom-format dump | 7 days on the server, 30 days off-site |
| `ignition-{stamp}-uploads.tar` | The uploads volume | Same |
| `ignition-{stamp}.sha256` | Checksums of both | Same |

`{stamp}` is the UTC start time, e.g. `20261209T180000Z`. The backups hold driver personal data (RA 10173): they leave the server only encrypted, and only the deploy operator can read them.

## 1. Set up nightly backups

Do this once per environment (staging and production), as the deploy operator on the VPS.

### 1.1 Install rclone and create the remote

1. Install rclone from the [official install script or a release package](https://rclone.org/install/). Check it with `rclone version`.
2. Run `rclone config` and create the storage remote for the chosen target (tech design §13):
   - **S3-compatible bucket** (Backblaze B2, Wasabi, AWS S3, Cloudflare R2): type `s3`, the provider, an access key limited to one bucket with list, read, write, and delete rights (the script deletes sets older than 30 days), and the region or endpoint. Name it `ignition-store`. If the provider offers versioning, turn it on with a lifecycle rule that expires noncurrent versions after 30 days, so a compromised server can't erase the history for good. Don't use compliance-mode object lock: the nightly prune would fail.
   - **Another company server:** type `sftp`, the host, a dedicated `ignition-backup` user, and an SSH key used only for this. Name it `ignition-store`.
3. Create a `crypt` remote named `ignition-offsite` over `ignition-store:ignition-backups`. Let rclone generate both passwords. Store them in the team's credential store now: without them, the off-site copies can't be read.
4. Restrict the config: `chmod 600 ~/.config/rclone/rclone.conf`.
5. Check the remote with `rclone lsd ignition-offsite:` (an empty listing is fine).

The destination used below is `ignition-offsite:{environment}`, e.g. `ignition-offsite:production`.

### 1.2 Add the backup monitor

In Uptime Kuma, add a **Push** monitor named `Ignition {environment} backup` with a heartbeat interval of 25 hours and alerts to the team channel. Copy its push URL. If the script fails or doesn't run, no ping arrives and the monitor alerts ([incidents](incidents.md#backup-missed)).

### 1.3 Run once by hand

From the deployment checkout, with the stack running:

```bash
cd /srv/ignition   # the deployment checkout
BACKUP_REMOTE=ignition-offsite:production deploy/backup.sh
ls -l ~/ignition-backups
rclone ls ignition-offsite:production
```

Expect three files locally and off-site, and `backup {stamp} done` at the end of the output. If the off-site copy fails, it can leave an incomplete set at the destination. Use the three files from one stamp and verify the checksums before restoring.

### 1.4 Schedule it

`crontab -e` as the deploy operator. Check the server time zone with `timedatectl`. The line below assumes UTC, where 18:00 is 02:00 in Manila; adjust the hour if it isn't UTC. 02:00 Manila is clear of business hours and the 07:00 to 18:00 reminder digest window.

```cron
0 18 * * * cd /srv/ignition && BACKUP_REMOTE=ignition-offsite:production BACKUP_PING_URL='https://uptime.example.com/api/push/TOKEN' deploy/backup.sh >> "$HOME/ignition-backup.log" 2>&1
```

Use the real checkout path and push URL. Keep the push URL out of the repo. The next morning, check the log and that the monitor is green.

| Setting | Meaning |
|---|---|
| `BACKUP_REMOTE` | Required. rclone destination |
| `BACKUP_DIR` | Local folder, default `$HOME/ignition-backups` |
| `BACKUP_PGSERVICE` | Set for external PostgreSQL. Named libpq connection for the environment-specific database backup login |
| `BACKUP_PING_URL` | Optional Uptime Kuma push URL, called only after a successful run |

Disk use: each set is roughly the database size plus the uploads size, kept 7 days. If the disk passes 80 %, see [incidents](incidents.md#disk-full).

## 2. Restore

Use this for a real recovery and for the drill. Restore into a fresh stack, never over the live volumes: keep the damaged ones for diagnosis. Note the start time; RTO is measured from here.

### 2.1 Prepare the target

1. A host prepared like [deploy §1](deploy.md#1-provision-the-host): Docker, the checkout, and rclone with the `ignition-offsite` remote (copy the passwords from the credential store, not from the old server).
2. Check out the release that made the backup (the deployed SHA recorded with the release), and make its images available as in [deploy §3](deploy.md#3-prepare-images-migrate-seed-and-start). Set `IMAGE_TAG`.
3. Create `.env` from `deploy/.env.example`:
   - A new `COMPOSE_PROJECT_NAME` (e.g. `ignition-restore`), so new, empty volumes are created.
   - The **same** `POSTGRES_USER` and `POSTGRES_DB` as the backed-up environment, because the dump's ownership and grants use those names. New passwords are fine.
   - Set `MIGRATION_DATABASE_URL` for that owner. When restoring with the current Compose initialization script, set `DATABASE_URL` to the new `ignition_app` login using `POSTGRES_APP_PASSWORD`. A legacy stack may use `vms_app` as its login. Fresh initialization makes it a grant role with no login, and `ignition_app` inherits those grants.
   - For a drill, use a scratch `DOMAIN` and `APP_ORIGIN` on a host where Caddy can bind its published ports. Leave `MAIL_TRANSPORT` empty to disable email, or point SMTP at an isolated test sink.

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
docker compose exec -T postgres sh -ec \
  'pg_restore --exit-on-error --single-transaction --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  < ~/ignition-restore/ignition-$stamp.dump
```

### 2.4 Restore the uploads

```bash
docker compose run --rm --no-deps -T --entrypoint tar api \
  -C /app/uploads -xf - < ~/ignition-restore/ignition-$stamp-uploads.tar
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

Run before go-live (NFR-06), then every 6 months and after any change to the backup script or the database version. Use a scratch server or VM that has no route to production. Delete the scratch stack, its volumes, and the downloaded files when done.

- **Before go-live** there's no Docker environment with data yet (development runs natively on Windows). On the scratch server:
  1. Deploy the release candidate ([deploy §3](deploy.md#3-prepare-images-migrate-seed-and-start)).
  2. Load synthetic data with the volume seed, `backend/prisma/seed-volume.ts` ([loadtest README](../../loadtest/README.md)), and upload a few attachments through the app.
  3. Run `deploy/backup.sh` against it, with the real off-site remote.
  4. Restore from off-site into a second `COMPOSE_PROJECT_NAME` (§2).

  The data is synthetic, so no real personal data is involved.
- **After go-live:** use the newest production set. It contains personal data, so the scratch server needs the same access controls as production.

Checklist:

- [ ] Backup set picked from off-site storage, not copied from the server
- [ ] Checksums pass
- [ ] Database and uploads restored, `migrate` reports nothing pending
- [ ] Health checks pass and an Admin signs in
- [ ] Three attachments open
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
