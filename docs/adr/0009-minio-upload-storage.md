# 0009. Private upload storage in MinIO

- **Status** Accepted
- **Date** 2026-12-04

## Context

The migrated attachments have database file IDs and `category/UUID` storage keys. The storage location must change while retaining attachments, download names, and access checks from [ADR-0004](0004-private-file-storage.md).

## Decision

Use a private MinIO bucket through `@aws-sdk/client-s3`, with path-style addressing, scoped credentials, and request timeouts. Keep the existing storage keys and stream objects through the API after the applicable CASL check. Use `FILE_STORAGE_DRIVER=s3` to select MinIO. The filesystem driver remains the default for existing installations and tests. Readiness checks the selected driver. Include the bucket contents in the coordinated database and uploads backup.

## Cutover

1. The operator gives each environment a private bucket or its own `S3_PREFIX` in a private bucket. Grant `s3:ListBucket` for that environment's prefix (or bucket root) and `s3:GetObject`, `s3:PutObject`, and `s3:DeleteObject` for its objects. Use the S3 API endpoint and keep credentials in server secret configuration.
2. Pause writes to attachments. Prepare a manifest of every live `storage_key` and `thumbnail_key` with its SHA-256 checksum. The approved legacy manifest covers the 205 imported attachments. Include any additional live keys before switching an environment that already has other uploads.
3. From `backend/`, run `pnpm run uploads:copy-to-s3 -- <source-directory> <file-manifest.json>` with `S3_*` variables configured. The command checks source bytes, verifies existing objects, and uploads missing objects using the original keys. Existing objects with different bytes stop the copy. Verified objects can be reused on retry.
4. Set `FILE_STORAGE_DRIVER=s3` for the API and verify readiness. Open an existing driver license, compliance document, and receipt. Test a new upload and check that a caller without access still gets 404. Re-enable normal writes after these checks.
5. Keep the original upload folder for rollback. If MinIO has accepted new writes, reconcile and copy any newly referenced files back before selecting the filesystem again.

## Consequences

VMS keeps the existing database schema and file URLs. The API depends on MinIO availability when configured for S3, and the operator maintains MinIO credentials and a restorable object backup.

## Alternatives considered

Filesystem-only storage remains available for local use. Public bucket URLs would bypass per-record access checks.
