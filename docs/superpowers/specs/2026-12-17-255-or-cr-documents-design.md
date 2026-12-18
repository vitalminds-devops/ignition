# #255 Separate OR and CR registration documents: design

Approved by the dev on 2026-12-17. Task T-8.2; PRD v3.1 (F3, AC-09.1, AC-09.5, AC-11.1, AC-12.5).

## Intent
Registration periods hold two required documents, the OR and the CR, so the fleet office can look up either one without opening the other. Insurance keeps one document. Dates, number, and compliance rules don't change.

## Approaches
- **Add a nullable `crDocumentFileId` next to `documentFileId` (picked).** `documentFileId` stays "the OR, or the insurance document". One additive migration; existing periods read back with their file as the OR; reminders, reports, and the API contract for insurance don't change.
- Rename to `orDocumentFileId` and add the CR: clearer for registration, but a breaking API change and churn in reminders and reports tests for the same behavior.
- A separate period-documents table: flexible, but more than two fixed slots need.

## Design
- **Schema:** `CompliancePeriod.crDocumentFileId String? @db.Uuid`, relation `crDocument` to `File` (`onDelete: Restrict`), index on it. Migration adds the column only.
- **API rules:**
  - Create REGISTRATION: `documentFileId` (OR) and `crDocumentFileId` both required.
  - Create INSURANCE: `crDocumentFileId` refused.
  - Update: a registration period that would still have no CR afterwards is refused, which is how the CR is asked for on old periods. An insurance period refuses `crDocumentFileId`.
  - The CR goes through the same `lockForAttachment` checks as the OR. The audit snapshot keeps `crDocumentFileId` at the top level, and the file owner resolver also matches the current and replaced CR (`crDocumentFileId.from`), so replaced CRs stay viewable under the same access check (ADR-0004, AC-12.2).
  - The Period view gains `crDocument` (same shape as `document`, or `null`).
- **Frontend:**
  - The period dialog and the New vehicle first-period section show **OR** and **CR** uploads for registration and **Document** for insurance.
  - On edit, both are "Replace … (optional)", but the CR is required when the period has none.
  - Compliance tab: a registration row shows **View OR / Download OR** and **View CR / Download CR**, and "CR not uploaded" when it's missing.
  - The document-field tutorial steps mention both uploads.
- **Tests:**
  - API tests for each issue acceptance criterion.
  - TC-09.x and TC-12.x updated.
  - Component tests for the two upload fields and the labeled actions.

## Non-goals
- No DB CHECK tying the CR to the type; the rule lives in the Zod schemas and the service.
- No backfill or migration prompt for old periods beyond the edit rule.
