# 0016. Back up MinIO uploads and keep the off-site copies in Cloudflare R2

- **Status:** Accepted
- **Date:** 2026-12-27

## Context
[ADR-0009](0009-offsite-backups-rclone.md) set up nightly backups for one server with a Docker uploads volume, and left the off-site target open. Production now uses the shared PostgreSQL 15 server and private MinIO storage ([ADR-0011](0011-minio-upload-storage.md)). `deploy/backup.sh` refused to run in that setup, so NFR-06 wasn't met. The API has no maintenance window at night, so stopping it for every backup isn't acceptable.

## Decision
- The off-site target is a private Cloudflare R2 bucket behind the rclone `crypt` remote from ADR-0009. Files and names are encrypted before they leave the server.
- `deploy/backup.sh` takes an optional `BACKUP_UPLOADS_SOURCE`, an rclone path to the MinIO bucket or prefix. It copies the files into the backup set and archives them under their storage keys, the same layout as the uploads volume.
- The API keeps running. The database is dumped first and the files are copied second. Files are written once under random keys, so files uploaded in between are harmless extras.
- The script compares the copied files with every storage key in the dump. If one is missing, it stops before the off-site copy and doesn't ping the monitor.
- An R2 bucket lock of 29 days protects the copies from a compromised server. R2 has no object versioning.

## Consequences
- The database and uploads of one set can be restored together, into MinIO or into a Docker volume. The restore drill needs no MinIO.
- Every set is a full copy: 7 on the server and 30 in R2. If the uploads grow too large for that, replace this with an incremental copy.
- A file deleted between the dump and the copy fails that night's backup, and the operator runs it again. The backup must finish before the 03:30 Manila orphan cleanup.
- Personal data is stored with a cloud provider, encrypted with passwords that only the company holds. The company approved this on 2026-12-27.

## Alternatives considered
- **Incremental copy of the bucket:** uses less storage, but needs its own retention for deleted files. Not needed until the size requires it.
- **MinIO bucket replication:** copies deletions too, isn't encrypted by us, and doesn't match a database dump.
- **Stopping the API during the backup:** simple, but takes the driver pages offline every night.
- **Another company server over SFTP:** no provider cost, but likely at the same site as production.
