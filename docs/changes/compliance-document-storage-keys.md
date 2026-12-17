# Organize compliance document uploads by type

- API spec and OpenAPI: `POST /files` requires `complianceType` for compliance documents. New attachments and replacements require the same type as the period. Existing documents remain accessible by file ID.
- Legacy import follow-up: the storage-copy manifest reader accepts flat and nested compliance keys. The rehearsal mapper still generates flat keys. It compares the generated file manifest with an existing journal when resuming, so changing its default would prevent resuming flat-key runs. A future importer change needs to preserve journals and file IDs while selecting nested keys for fresh runs.
