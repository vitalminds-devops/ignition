# 0004. File storage: private Docker volume served through the API

- **Status:** Accepted
- **Date:** 2026-11-24

## Context
The legacy system served driver licenses, registration and insurance documents, and car wash photos from public URLs (reference §6). The PRD needs all uploads private (NFR-03), access checked per record, documents kept after edits (AC-11.1), and photos from phones. The volume is small: under 100 vehicles and a few thousand photos a year.

## Decision
- Files are stored on a named Docker volume mounted into the API at `UPLOADS_DIR`, under random UUID names in per-category folders.
- A `files` table records id, category, original name, MIME type (from magic bytes), size, uploader, and thumbnail id. Domain records reference file ids.
- Files are served only by `GET /api/v1/files/{id}`, which loads the owning record through CASL (`accessibleBy`) and streams the file with `Content-Disposition` and `X-Content-Type-Options: nosniff`. Caddy never serves the volume.
- Checks:
  - Size limits per category: 5 MB for documents and receipts, 10 MB for odometer photos.
  - Allowed types by real file type (`file-type`).
  - SVG and HTML always refused.
- `sharp` makes small thumbnails for lists.
- The volume is included in the nightly off-site backup.

## Consequences
- No public file URLs, and no extra cloud service or cost.
- Disk use on the VPS must be watched. A few GB a year is expected.
- Moving to S3-compatible storage later means changing `FilesService` and copying the files. The `files` table and the API URLs stay the same.

## Alternatives considered
- **S3-compatible object storage:** more scalable and off-server by default, but a monthly cost and more setup than this scale needs.
