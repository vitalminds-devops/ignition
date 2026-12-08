# #59 Backups, restore drill, and runbooks

- Tech design: §9 NFR-06 row describes the nightly `deploy/backup.sh` cron job, 7 days local and 30 days off-site, and the Uptime Kuma push alert; §10 adds host cron settings `BACKUP_REMOTE`, `BACKUP_DIR`, `BACKUP_PING_URL`; §13 records that the off-site mechanism is an rclone remote (target still open).
- ADR: added ADR-0009 (off-site backups with a host cron script and an rclone remote).
- Runbooks: added `docs/runbooks/backup-restore.md` and `docs/runbooks/incidents.md`; `docs/runbooks/deploy.md` §2 links the backup runbook.
- README index: list ADR-0009 and the two new runbooks.
