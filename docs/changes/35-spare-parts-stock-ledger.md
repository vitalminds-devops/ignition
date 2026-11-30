# #35 Spare parts and stock ledger API

- Data model documents the interim job-order reference and the foreign key delivered by #37.
- The API spec and OpenAPI document the interim 404 response for supplied job-order IDs, 400 validation for malformed part IDs, and the globally specified 409 when an idempotent stock request is still running.
- Verification covers TC-33.1–TC-35.3, TC-BR-31, stock idempotency, and the access matrix.
