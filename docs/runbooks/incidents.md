# Handle Ignition incidents

> Status: Draft · Version 0.3 · Updated 2026-12-28 · Owner: DevOps

What to do when Ignition is down, slow, losing data, or exposed. The deploy operator on duty runs the server commands from the deployment checkout. Commands assume the environment's `.env` and `IMAGE_TAG` are in place, as in [deploy](deploy.md).

## Severity

| Level | Examples | Response |
|---|---|---|
| SEV-1 | Site down for everyone; data lost or corrupted; personal data exposed | Start now, any hour. Update the team channel every 30 minutes |
| SEV-2 | One area broken (fuel entry, job orders, driver pages); backup missed; reminder digest failed | Same business day |
| SEV-3 | Cosmetic, slow pages, a workaround exists | Log an issue (`report-bug`) |

## First response

1. Acknowledge the alert in the team channel and name who's handling it.
2. Check what's broken from outside the server:

   ```bash
   site_origin=https://ignition.example.com
   for path in /healthz /api/health/live /api/health/ready; do
     curl --silent --show-error --max-time 10 "$site_origin$path"; echo " $path"
   done
   ```

3. On the server, check the services and recent logs:

   ```bash
   docker compose ps
   docker compose logs --since 30m --tail 200 api
   df -h / && docker system df
   ```

4. Change one thing at a time and write down each step with its time. Don't delete volumes, don't run `docker compose down -v`, and don't reset the database: a restore needs the damaged state kept for diagnosis.
5. When it's fixed: post a summary (what happened, impact window, cause, fix) and open issues for follow-ups. SEV-1 incidents get a short review within a week.

## Playbooks

### Site down

- **`docker compose ps` shows a service unhealthy or restarting:** read its logs. Common causes: a bad `.env` value after an edit (`docker compose config --quiet` to check), the database not ready, or the disk full.
- **All services healthy but the site doesn't load:** check DNS, the firewall (TCP 80 and 443), and Caddy's logs (`docker compose logs caddy`). TLS renewal fails when port 80 is blocked or DNS changed.
- **Started right after a deploy:** roll back with [deploy §5](deploy.md#5-roll-back-a-failed-deployment).
- **Restart one service:** `docker compose up -d --no-build --wait {service}`.
- **Host lost or volumes damaged:** restore on a new host with [backup and restore §2](backup-restore.md#2-restore). Target: running again within 4 hours with at most 24 hours of data lost.

### Disk full

1. `df -h /` and `docker system df` to see what's using it.
2. Safe to clear: old local backup sets beyond the last 3 (they're also off-site; check with `rclone ls`), rotated logs, and unused images from old releases (`docker image rm ignition-api:{old-tag}`, keeping the current and previous tags for rollback).
3. Never delete the `postgres-data` or `uploads` volumes. Don't run `docker system prune`: it can remove the images needed for rollback.
4. If the disk keeps filling, resize it and open an issue.

### Backup missed

The Uptime Kuma backup monitor alerts when no successful backup ping arrived in 25 hours. Until a backup succeeds, the RPO is at risk.

1. Read the end of `~/ignition-backup.log`. The last lines name the step that failed.
2. Common causes: `BACKUP_REMOTE` storage full or credentials expired (`rclone lsd ignition-offsite:`), the disk full (above), the stack down when cron ran, or the database server or MinIO unreachable.
   - **"missing from"** the uploads source: a listed file is in the database but not in MinIO. Run the backup again, since a file deleted during the backup causes this once. If it repeats, check `BACKUP_UPLOADS_SOURCE`, then treat it as data loss (SEV-1) and look for the file in earlier backups.
3. Fix the cause, then run the backup by hand ([backup and restore §1.5](backup-restore.md#15-run-once-by-hand)) and confirm the monitor turns green.

### Reminder digest not sent

The Admin settings page shows the last reminder run and its outcome. The digest retries every 30 minutes until 18:00 Manila time (ADR-0006).

1. Look for `reminder.email_failed` in the API logs: `docker compose logs --since 24h api | grep reminder.`
2. Check the SMTP provider (Brevo) status, the account's sending limit, and the `SMTP_*` settings.
3. Once SMTP works, the next retry tick sends it the same day. After 18:00 it goes out the next morning; tell the Fleet Officer to check the compliance list in the meantime.

### Slow pages

1. `docker stats --no-stream` for CPU and memory per container; each has a memory limit in Compose.
2. Look for slow requests in the API logs and compare with the load test baseline in the test plan run notes (NFR-01).
3. Restarting the API clears in-memory rate limits only; it's safe but rarely the fix. Open an issue with the slow endpoint and its query.

### Leaked secret

A password, SMTP key, `crypt` password, or `.env` file committed, logged, or pasted somewhere it shouldn't be.

1. Rotate it now: deleting the commit or message isn't enough.
   - Database passwords: change the role password in PostgreSQL, then update `.env` and restart the API.
   - SMTP key: create a new key in Brevo, update `.env`, restart the API, delete the old key.
   - rclone credentials: create new storage keys, update `rclone.conf`, revoke the old ones.
2. Check the logs and provider dashboards for use of the leaked value.
3. If it could have exposed personal data, continue below.

### Personal data breach

Driver names, license numbers and images, birthdates, contact numbers, and user accounts are personal data under the Data Privacy Act (RA 10173).

1. Contain it: revoke access, rotate credentials, and take the affected path offline if needed. Keep logs and volumes as evidence.
2. Tell the company's Data Protection Officer at once, with what's known: what data, how many people, since when.
3. The DPO decides on notifying the National Privacy Commission and the affected people. NPC rules require it within 72 hours of knowing about a breach that is likely to cause serious harm, so don't wait for the full picture.
4. Record the timeline and actions for the DPO's report.

## Contacts

Keep the on-call operator, the Data Protection Officer, the VPS provider's support, and the SMTP provider's support in the team's internal contact list, not in this repo.

See also [deploy](deploy.md) and [backup and restore](backup-restore.md).

## Change log

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-11 | Document nightly off-site backups, restore drills, and incident response. See ADR-0009 (#59). |
| 0.3 | 2026-12-28 | Add the MinIO causes and the missing-file check to the missed backup steps (#59). |
