# #59 Back up the deployed setup and prepare the restore drill

- ADR: added ADR-0016 (MinIO uploads in the nightly backup, Cloudflare R2 as the off-site target); add it to the index in `docs/README.md`
- Tech design: updated NFR-06 in §9 and the off-site target in §13; added env vars `BACKUP_UPLOADS_SOURCE` and `BACKUP_UPLOADS_CA_CERT`
- Backup and restore runbook: setup for external PostgreSQL, MinIO, and R2; restore into PostgreSQL 15; drill on a separate machine
- External PostgreSQL and incident runbooks: updated the MinIO backup steps
