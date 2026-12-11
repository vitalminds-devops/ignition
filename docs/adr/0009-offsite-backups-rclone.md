# 0009. Off-site backups: host cron script with an rclone remote

- **Status:** Accepted
- **Date:** 2026-12-08

## Context
NFR-06 needs daily database and file backups kept 30 days, with at most 24 hours of data lost and 4 hours to restore. Production is one VPS, so a copy must leave the server every night. The off-site target is still open (tech design §13): an S3-compatible bucket or another company server. The backups hold driver personal data (RA 10173).

## Decision
- A host script, `deploy/backup.sh`, runs nightly from cron at 02:00 Manila. It takes a custom-format `pg_dump` first, then a tar of the uploads volume, checks both, and writes SHA-256 checksums.
- It keeps 7 days on the server and copies each set with rclone to the remote named by `BACKUP_REMOTE`, where sets older than 30 days are deleted.
- The remote is an rclone `crypt` remote over either an S3 bucket or SFTP, so the copies are encrypted before they leave the server and the target can change by editing `rclone.conf` only.
- After a successful run, the script calls `BACKUP_PING_URL`, an Uptime Kuma push monitor that alerts when no ping arrives in 25 hours.

## Consequences
- No change to the app images or Compose files. rclone is installed on the host, not in the app.
- The same script works for staging and production with their own remotes.
- Losing the `crypt` passwords makes the off-site copies unreadable. They're kept in the team's credential store, outside the server.
- The dump and the uploads tar are taken a few seconds apart. Files uploaded in between are extra files in the archive, which is harmless.

## Alternatives considered
- **A backup container in Compose:** keeps everything in Docker but needs Compose changes and Docker socket access for `pg_dump`. No gain over host cron for one server.
- **`aws s3` CLI or `rsync` only:** each fits one target type; rclone covers both.
- **Provider snapshots of the VPS:** not portable, not encrypted by us, and usually kept on the same provider.
