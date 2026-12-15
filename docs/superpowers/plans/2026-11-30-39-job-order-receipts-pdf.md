# Job Order Receipts, PDF, and Vehicle Totals Implementation Plan

**Goal:** Deliver the receipt and printable job order APIs and populate the existing vehicle maintenance totals for #39 (T-3.7).

**Architecture:** Reuse the private file resolver, audit transactions, job order detail view, and vehicle summary date range. Add the documented receipt join table and render the PDF on the server with `pdfmake`.

**Spec:** US-22, US-23, BR-21, AC-06.3, the receipt and PDF API contracts, UI flow 5, and TC-22.1–TC-22.3, TC-23.1, TC-06.3, and TC-PDF-01.

## Decisions for approval

- [x] Approved the plan, receipt migration, and pdfmake dependency with types if needed.
- [x] Keep one readable A4 page with full totals and a note for omitted details.
- [x] Count and sum non-cancelled orders by inclusive requested-date range.

## Receipt API

- [ ] Run `sync-docs` in plan mode after approval. Add failing API tests to `backend/test/job-order-receipts.e2e-spec.ts` for list, bulk attach and remove, authentication, office permissions, unknown orders and receipts, and 1–10 distinct IDs. Cover invalid category, other uploaders, reused uploads, batch rollback, same-file races, and final-state restrictions.
- [ ] Add the documented receipt table, constraints, indexes, and relations in `backend/prisma/schema.prisma` and a focused migration. Apply to the isolated test database and regenerate the development client with the existing Prisma commands.
- [ ] Add the receipt endpoints in `job-orders.controller.ts` and a focused receipt service. Lock the job order using the same sequence as lifecycle mutations. Validate uploaded files in stable ID order using `FilesService.lockForAttachment`. Attach on Completed and block attach on Cancelled. Block remove on both terminal states. Record attach and remove audits with the receipt changes and use existing orphan cleanup on removal.
- [ ] Register a `JOB_ORDER_RECEIPT` owner through `FileOwnerRegistry` so referenced downloads and thumbnails follow job order read permissions and denied access returns 404. Test allowed and denied downloads and receipt removal. Populate `receiptCount` and server-calculated receipt actions on job order details.

## Printable PDF

- [ ] Add failing API coverage for authentication, authorization, not found, and the PDF content, A4 dimensions, page count, signatures, and large input behavior selected above.
- [ ] Add the approved PDF package. Implement a focused renderer in the job orders module and return a PDF stream from `GET /job-orders/{jobOrderId}/pdf`. Reuse the persisted job order data for vehicle and request details, materials, full-order PHP totals, approval, and requested, approved, and completed signature lines. Verify CI's container can load the embedded fonts.

## Vehicle maintenance totals

- [ ] Add API cases in `backend/test/vehicles.e2e-spec.ts` for inclusive date boundaries, vehicle isolation, status inclusion, precision, zero totals, and unchanged fuel metrics and authorization.
- [ ] Replace the placeholder in `VehiclesService.summary` with a Prisma count and Decimal aggregate using the approved dates and statuses. Preserve the current response shape. The vehicle UI already consumes the maintenance totals response.

## Verification and merge

- [ ] Update from `origin/development`. Verify lint, typecheck, unit tests, build, backend API tests, affected Playwright journeys, and the docs check. Use a headed browser to verify the existing vehicle summary with test job orders and capture desktop and phone screenshots.
- [ ] Open the PR with `Closes #39`, test results, migration and package notes, and screenshots. After every CI check passes and GitHub reports CLEAN, squash-merge, verify the issue closes, update `development`, and remove the task branch.

## Docs impact

- Correct receipt response examples in the API spec and OpenAPI where they depict a license image. Remove the staging notes for receipt actions and maintenance totals. Document the approved PDF overflow and maintenance totals rules in the relevant contract and test plan sections.
- Reconcile the receipt implementation with the existing data model. The job order receipt and print controls belong to #41.
- Record the updates in `docs/changes/39-job-order-receipts-pdf.md`.
