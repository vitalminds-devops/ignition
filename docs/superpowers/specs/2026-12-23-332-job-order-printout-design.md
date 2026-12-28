# #332 Enhanced job order printout: design

Task T-8.8. Scope and look are settled in PRD AC-23.1 to AC-23.6, ADR-0014, and the reviewed mockup (https://claude.ai/artifact/3zebN9vSDzCYNzGCEhG17s, v5).

## Intent
Motorpool staff print a job order to sign on paper and file with its receipts. The printout should read like a formal form, never cut anything off, and carry the receipts themselves.

## Goals
- The mockup's form: header with QR and status stamp, job order and vehicle grid, work text, materials matching the form's fields with page subtotals, cost summary with amount in words, notes, five signature lines with dates and role designations, footer on every page.
- Receipts after the form, one per page, in upload order: JPG/PNG as images, PDF receipts page by page, unreadable ones as a placeholder page.

## Non-goals
- No schema change, no API contract change (`GET /job-orders/{id}/pdf` keeps path, permission, response type), no frontend change.
- No admin setting for company details; they're constants.

## Anti-goals
- Text on receipt pages in a different font or numbering from the form.
- Any receipt readable through the printout by someone who can't read the job order.

## Constraints
- Receipts are read only after the route's existing `read JobOrder` check; receipt access already equals job order read access (`JobOrderReceiptsService.canRead`).
- Money stays `Prisma.Decimal`; the amount in words works from the Decimal string, never a float.
- Up to 10 receipts per upload, 5 MB each; the printout reads them sequentially to bound memory.

## Approaches
1. **pdfmake for every page, pdf-lib only embeds PDF receipt pages into frames (picked).** pdfmake lays out the form and every receipt page (heading, image or empty frame, footer), so fonts, "Page X of Y", and the receipt list's page references (pdfmake `pageReference`) are native. pdf-lib then draws each PDF receipt page, scaled, into its frame at fixed coordinates. Needs PDF receipt page counts up front, which pdf-lib reads when loading.
2. pdfmake for the form, pdf-lib appends receipts and stamps headers and footers. Footer text on receipt pages would need fontkit to match Roboto, and the receipt list's page numbers need a second render.
3. Images only, PDF receipts listed by name. Rejected in the change request; PDF receipts are often the official invoices.

## Design
- `job-order-print.ts`: loads the printout data in its own query: the order with materials (spare part code), vehicle (ownership, category, company names), users with role (created, submitted, approved, completed), driver, receipts with file metadata and uploader in upload order. Plus the printing user's name from the session.
- `amount-in-words.ts`: pesos and centavos in words, unit tested.
- `job-order-pdf.ts`: the document definition per the mockup; header (first page full, later pages slim), footer with `Page X of Y`, print time in Asia/Manila, printer name. Receipt pages: heading "Receipt N of M", file name, uploader, upload date; then the image (`sharp` rotate + resize to JPEG, `fit` to the frame), an empty frame per PDF receipt page, or the "couldn't be printed" text.
- Assembly: read each receipt from storage; PDF receipts are loaded with pdf-lib (failure → placeholder). Render pdfmake, then open the result with pdf-lib and `embedPage` each PDF receipt page into its frame.
- QR: pdfmake `qr` with `APP_ORIGIN` + `/job-orders/{id}`.
- Status stamp: status label plus its date (completed, cancelled, approved, submitted, or requested date, whichever applies).
- Company: placeholder constants marked `[Company name]` and `[Company address]`, no logo until the dev supplies one (PRD open question). The pdfmake local-file policy stays fonts-only until a logo is bundled.
- `pdf-lib@1.17.1` added to the backend (approved by the dev 2026-12-23).

## Tests
- Unit: amount in words (zero, centavos, thousands, millions).
- API (replacing the one-page test): valid A4; 60 materials and long text run to more pages with every material line present; JPG, PNG, and PDF receipts add the right number of pages in order; an encrypted or broken PDF receipt adds one placeholder page; a cancelled order shows its cancel reason; 404 for an unknown order, 403 for a role that can't read job orders.

## Left to the builder
Exact spacing, column widths, and font sizes, following the mockup.
