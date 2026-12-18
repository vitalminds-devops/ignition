# #255 Separate OR and CR registration documents: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registration periods carry two required documents, the OR and the CR, each with its own View and Download. Insurance keeps one document.

**Architecture:** `documentFileId` stays "the OR, or the insurance document". A new nullable `crDocumentFileId` holds the CR. The rules live in the compliance Zod schemas and `ComplianceService`. The frontend reuses `FileUploadField` and `DocumentActions` with labels. Storage keys stay `COMPLIANCE_DOCUMENT/{uuid}` (flat, decided by the dev).

**Tech Stack:** NestJS 12 + Prisma 7 + Zod, Vitest + Supertest; Next.js + React Hook Form + Testing Library; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-17-255-or-cr-documents-design.md`

## Global Constraints
- API field names: `crDocumentFileId` (input) and `crDocument` (output, same shape as `document`, or `null`). `document`/`documentFileId` keep their names (additive change, stays v1).
- Copy:
  - Labels: "OR", "CR", "Document" (insurance), "Replace OR (optional)", "Replace CR (optional)", "Replace document (optional)".
  - Errors: "Attach the OR.", "Attach the CR.", "Attach the document.", "Insurance periods have one document.", "Use different files for the OR and the CR."
  - Actions: "View OR", "Download OR", "View CR", "Download CR". Missing CR: "CR not uploaded".
- Each file keeps the existing checks: category `COMPLIANCE_DOCUMENT`, PDF/JPG/PNG ≤ 5 MB, `lockForAttachment`, served only through `GET /files/{id}` after `complianceDocumentResolver.canRead` (ADR-0004).
- Schema change approved by the dev on 2026-12-17. Never run `migrate reset`, `db push`, or `migrate deploy`.

## Review Focus
1. The same file id sent as both OR and CR → 400 "Use different files for the OR and the CR." (Task 2 test).
2. Edit an old registration period (no CR) and change only the end date → 400 on `crDocumentFileId` "Attach the CR." (Task 2 test). The edit dialog marks the CR as required for that period (Task 3 test).
3. A replaced CR, once orphan cleanup runs, still opens for a Viewer (Task 2 test, mirrors TC-11.1).
4. Insurance create or edit with `crDocumentFileId` → 400 "Insurance periods have one document." (Task 2 test).
5. A voided registration period with a CR still shows both actions (Task 4 test).

---

### Task 0: Docs (sync-docs plan mode)
- [ ] Run `sync-docs` in `plan` mode with the Docs impact below, then commit the docs and `docs/changes/255-or-cr-documents.md`.

**Docs impact:**
- Data model: add `crDocumentFileId` (nullable FK to files, indexed) to CompliancePeriod, and update the Prisma draft.
- API: `createPeriod`, `updatePeriod`, and `initialPeriods` take `crDocumentFileId`; the Period schema gains `crDocument` (nullable). Document the new 400 messages in `api-spec.md` and `openapi.yaml`.
- UI flows: the period form fields (OR, CR, Document) and the Compliance timeline's View/Download OR and CR, plus "CR not uploaded".
- Test plan: update TC-09.1, TC-09.4, TC-11.1, and TC-12.2–12.4 for two documents. Add a case for an old single-document period (AC-09.5, AC-12.5).

### Task 1: Schema and migration

**Files:**
- Modify: `backend/prisma/schema.prisma` (CompliancePeriod, and the File back-relation)
- Create: `backend/prisma/migrations/{timestamp}_add_compliance_period_cr_document/migration.sql` (generated)

- [ ] **Step 1:** Add `crDocumentFileId String? @map("cr_document_file_id") @db.Uuid` and `crDocument File? @relation("PeriodCrDocument", fields: [crDocumentFileId], references: [id], onDelete: Restrict)`, plus `@@index([crDocumentFileId])`. On `File`, add `crCompliancePeriods CompliancePeriod[] @relation("PeriodCrDocument")`.
- [ ] **Step 2:** With the dev DB up, run `cd backend && pnpm exec prisma migrate dev --name add_compliance_period_cr_document && pnpm exec prisma generate`. Expected: the SQL only adds a nullable column, its FK (`ON DELETE RESTRICT`), and an index. Stop if it reports drift or offers a reset.
- [ ] **Step 3:** Run `pnpm exec tsc --noEmit`. Expected: pass.
- [ ] **Step 4:** Commit: `feat(backend): add cr document column to compliance periods`.

### Task 2: Backend rules and API tests

**Files:**
- Modify:
  - `backend/src/compliance/compliance.schemas.ts`
  - `backend/src/compliance/compliance.service.ts`
  - `backend/src/compliance/compliance-view.ts`
  - `backend/src/compliance/compliance-document.resolver.ts`
  - `backend/src/vehicles/vehicle-compliance.registry.ts`
- Test:
  - `backend/test/compliance.e2e-spec.ts`
  - `backend/test/vehicles.e2e-spec.ts` (the "two first registrations" case gets a `crDocumentFileId`)

**Interfaces:**
- Produces:
  - `PeriodView.crDocument: PeriodView['document'] | null`.
  - `periodFields` gains `crDocumentFileId: idSchema.optional()`.
  - `InitialPeriod.crDocumentFileId?: string`.
  - `toPeriodSnapshot` gains top-level `crDocumentFileId`.

- [ ] **Step 1: Update the helpers.** `addPeriod` also uploads and sends `crDocumentFileId` when `type` is REGISTRATION (default), unless `fields.crDocumentFileId === null`, which omits it. The `period()` helper in TC-04.4 does the same for REGISTRATION.
- [ ] **Step 2: Write the failing tests.**
  - `it('requires the OR and the CR on a registration period (TC-09.5)')`:
    - Missing `crDocumentFileId` → 400, details `[{ field: 'crDocumentFileId', message: 'Attach the CR.' }]`.
    - The same id for both → 400 "Use different files for the OR and the CR.".
    - With both → 201, `document.id` = OR id, `crDocument.id` = CR id.
  - `it('keeps one document on insurance periods')`: INSURANCE with `crDocumentFileId` → 400 "Insurance periods have one document."; without it → 201 with `crDocument: null`. A PATCH on that insurance period with `crDocumentFileId` → 400, same message.
  - `it('reads an old registration period with its file as the OR and asks for the CR on edit (AC-09.5)')`:
    - Create the period with Prisma directly (no CR). GET the list → `document.id` = the file, `crDocument: null`.
    - PATCH `{ endDate }` → 400 field `crDocumentFileId` "Attach the CR.".
    - PATCH `{ endDate, crDocumentFileId }` → 200.
  - Extend TC-11.1 (`corrects a period and keeps the replaced document`):
    - Also replace the CR in a second PATCH.
    - The audit changes include `crDocumentFileId: { from: oldCr, to: newCr }`.
    - After `removeOrphans`, a Viewer gets 200 on `GET /files/{oldCr}`.
  - Extend TC-12.2 (`serves a period document only to roles that may see the vehicle`): the same allowed and denied roles apply to the CR's file id.
  - Extend TC-09.4: a CR with a fake or wrong-category id is refused the same way as the OR.
- [ ] **Step 3:** Run `cd backend && pnpm run test:e2e -- compliance`. Expected: the new assertions FAIL.
- [ ] **Step 4: Implement.**
  - Schemas:
    - `createPeriodSchema` gets refines: REGISTRATION requires `crDocumentFileId` (path `crDocumentFileId`, "Attach the CR."); INSURANCE refuses it ("Insurance periods have one document."); both ids must differ (path `crDocumentFileId`).
    - `updatePeriodSchema` refuses the same OR and CR ids when both are sent.
  - `ComplianceService.update`:
    - After `loadActive`, an INSURANCE period refuses `input.crDocumentFileId`.
    - For a REGISTRATION period, take the resulting CR as `input.crDocumentFileId ?? before.crDocumentFileId` and the resulting OR the same way. Refuse a missing CR or an OR equal to the CR with the same `ApiException(400, 'VALIDATION_FAILED', …)` shape used for `endDate`.
    - `attach` a changed CR, and write `crDocumentFileId` in `data`.
  - `createPeriod`: `attach` and save `crDocumentFileId` when present.
  - View: `periodSelect` adds `crDocumentFileId` and `crDocument` (same sub-select as `document`). `toPeriodView` maps `crDocument` the same way or to `null`. `toPeriodSnapshot` adds `crDocumentFileId`.
  - Resolver: `periodIdsFor` matches `OR: [{ documentFileId: fileId }, { crDocumentFileId: fileId }]`, and the audit query also matches `path: ['crDocumentFileId', 'from']`. Update the JSDoc to say "OR, CR, or insurance document".
- [ ] **Step 5:** Run `pnpm run test:e2e` (whole suite, so the reminders, reports, and vehicles specs still pass), then `pnpm exec vitest run`, `pnpm run lint`, and `pnpm exec tsc --noEmit`. Expected: all pass.
- [ ] **Step 6:** Commit: `feat(compliance): require separate or and cr registration documents`.

### Task 3: Upload fields (period dialog and New vehicle)

**Files:**
- Modify:
  - `frontend/src/features/compliance/api.ts` (`CompliancePeriod.crDocument: CompliancePeriod['document'] | null`)
  - `frontend/src/features/compliance/period-dialog.tsx`
  - `frontend/src/features/vehicles/schemas.ts`
  - `frontend/src/features/vehicles/first-period-section.tsx`
  - `frontend/src/features/vehicles/vehicle-form.tsx`
- Test:
  - `frontend/src/features/compliance/period-dialog.test.tsx`
  - `frontend/src/features/vehicles/vehicle-form.test.tsx`

- [ ] **Step 1: Write the failing tests.**
  - Period dialog, add registration: shows file fields labelled "OR" and "CR". Submitting with only the OR shows "Attach the CR."; with both, the body has `documentFileId` and `crDocumentFileId`.
  - Period dialog, add insurance: a single "Document" field and no CR in the body.
  - Period dialog, edit a registration period that has a CR: "Replace OR (optional)" and "Replace CR (optional)", and only changed fields are sent.
  - Period dialog, edit a period with `crDocument: null`: the CR field is labelled "CR", and saving without it shows "Attach the CR.".
  - Vehicle form: the included first registration shows OR and CR fields and requires both ("Attach the OR.", "Attach the CR."). The submitted `initialPeriods[0]` has both ids. Insurance has one "Document" field and no `crDocumentFileId`.
- [ ] **Step 2:** Run `cd frontend && pnpm exec vitest run src/features/compliance/period-dialog.test.tsx src/features/vehicles/vehicle-form.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Period dialog:
    - `periodFormSchema` adds `crDocumentFileId: z.string()` and `isCrRequired: z.boolean()`, and a refine for path `crDocumentFileId`, "Attach the CR.".
    - The existing OR refine says "Attach the OR." for registration (add `type` to the form values, or pass the message in; implementer's call).
    - `FIELDS` gains `'crDocumentFileId'`. Default `isCrRequired = type === 'REGISTRATION' && !period?.crDocument`.
    - Render a second `Controller`/`FileUploadField` for the CR when the type is REGISTRATION, inside the same `data-tour="period-document"` wrapper.
  - Vehicle form: `periodDraft` gains `crDocumentFileId: z.string()`. The superRefine requires it for REGISTRATION and uses the OR/CR messages. `first-period-section` renders the CR field for REGISTRATION. `vehicle-form.tsx` adds `crDocumentFileId` to registration's initial period only, and `''` to the draft defaults.
  - Tutorial copy: the add step reads "Upload the OR and the CR, or the policy, each as a PDF, JPG, or PNG up to 5 MB." The edit step reads "Leave them empty to keep the current files. A replaced file stays in the history."
- [ ] **Step 4:** Rerun the Step 2 command; expect PASS. Then run `pnpm exec vitest run`, `pnpm run lint`, and `pnpm exec tsc --noEmit`.
- [ ] **Step 5:** Commit: `feat(frontend): add separate or and cr uploads to registration forms`.

### Task 4: Compliance tab actions and Playwright

**Files:**
- Modify:
  - `frontend/src/features/compliance/compliance-tab.tsx`
  - `frontend/e2e/compliance-renewal.spec.ts`
- Test: `frontend/src/features/compliance/compliance-tab.test.tsx`

- [ ] **Step 1: Write the failing tests.**
  - A registration period with both files shows buttons "View OR" and "View CR" and links "Download OR" and "Download CR" whose `href`s point at the two file ids.
  - A registration period with `crDocument: null` shows "CR not uploaded" and no CR actions.
  - An insurance period shows "View document" and "Download".
  - A voided registration period still shows both pairs.
- [ ] **Step 2:** Run `pnpm exec vitest run src/features/compliance/compliance-tab.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** For REGISTRATION, render `<DocumentActions document={period.document} viewLabel="View OR" downloadLabel="Download OR" hasTutorials />`, then either `period.crDocument` with "View CR"/"Download CR" or `<span className="text-[13px] text-muted-foreground">CR not uploaded</span>`. Insurance stays as is.
- [ ] **Step 4:** Update `compliance-renewal.spec.ts`: the registration renewal fills both `getByLabel('OR')` and `getByLabel('CR')` file inputs (replace the single `input[type="file"]` locator). Its seeded `period()` helper sends a CR for REGISTRATION.
- [ ] **Step 5:** Run `pnpm exec vitest run`, `pnpm run lint`, `pnpm exec tsc --noEmit`, `pnpm run build`, and `pnpm exec playwright test e2e/compliance-renewal.spec.ts`. Expected: all pass.
- [ ] **Step 6:** Commit: `feat(frontend): show separate or and cr document actions`.

### Task 5: Finish
- [ ] Merge `origin/development`, then run `sync-docs` in `check` mode and commit any doc fixes.
- [ ] Before the push, run backend `pnpm run build` and `pnpm run test:e2e`, and frontend `pnpm run build` plus the Playwright spec. Then `git push -u origin feat/255-separate-or-cr-documents`.
