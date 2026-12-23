# Enhanced Job Order Printout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the one-page job order PDF with the multi-page form from the reviewed mockup, followed by the job order's receipts.

**Architecture:** A print loader (`job-order-print.ts`) gathers everything the printout needs in one query. A pure builder (`buildJobOrderDocument`) turns it into a pdfmake document definition, which lays out every page, receipt pages included. pdf-lib then embeds each PDF receipt page into the empty frame pdfmake left for it.

**Tech Stack:** NestJS 12 (ESM), Prisma 7, pdfmake 0.3.16, sharp 0.35.6, pdf-lib 1.17.1 (new), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-23-332-job-order-printout-design.md`, plus PRD AC-23.1 to AC-23.6 and ADR-0014.

## Global Constraints

- No schema change. `GET /job-orders/{id}/pdf` keeps its path, `@Can('read', 'JobOrder')`, `application/pdf` response, and headers.
- Money stays `Prisma.Decimal` or its fixed-2 string; never convert amounts to `number`.
- Dates print as Asia/Manila; the footer shows the print time as `YYYY-MM-DD HH:mm (Asia/Manila)`.
- Company header uses placeholder constants `[Company name]` and `[Company address]` and no logo; keep the pdfmake local-file policy limited to the fonts.
- Designation = the user's `jobTitle`, falling back to the role label (Admin, Fleet Officer, Maintenance Officer, Viewer). Received by shows the job order's driver with "Driver".
- QR content: `` `${appConfig.origin}/job-orders/${id}` ``.
- Receipts in upload order: `orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]`, the same as `JobOrderReceiptsService.list`.
- Add `pdf-lib@1.17.1` exactly (approved by the dev on 2026-12-23). No other new packages.

## Review Focus

- A material line with no linked part and no remarks prints dashes in Part code and Remarks; it must not shift columns (Task 2 test).
- A job order with no driver, approver, or completer leaves those signature names blank but keeps the labels and date lines (Task 2 test).
- A huge phone photo (e.g. 4000×3000, EXIF-rotated) prints upright and within the frame; the API must not run out of memory (Task 3 test uses a rotated JPEG).
- A PDF receipt that loads but has zero pages counts as unreadable and gets a placeholder page rather than a crash (Task 3 test).
- Receipt pages always land at the end, one per page, so the page index arithmetic holds; a long receipt heading (255-character file name) must not push the frame to a second page (Task 3 test).

---

### Task 1: Amount in words

**Files:**
- Create: `backend/src/job-orders/amount-in-words.ts`
- Test: `backend/src/job-orders/amount-in-words.spec.ts`

**Interfaces:**
- Produces: `export function amountInWords(amount: string): string` taking a fixed-2 decimal string such as `'44960.50'`.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([
  ['0.00', 'Zero pesos only'],
  ['1.00', 'One peso only'],
  ['44960.50', 'Forty-four thousand nine hundred sixty pesos and fifty centavos only'],
  ['1000000.01', 'One million pesos and one centavo only'],
  ['999999999.99', 'Nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine pesos and ninety-nine centavos only'],
])('writes %s in words', (amount, words) => {
  expect(amountInWords(amount)).toBe(words);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd backend && pnpm exec vitest run src/job-orders/amount-in-words.spec.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `amountInWords`**

Split the string at the dot into integer pesos and two-digit centavos; no floats. Groups of three digits with "million" and "thousand"; tens joined by a hyphen.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd backend && pnpm exec vitest run src/job-orders/amount-in-words.spec.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add backend/src/job-orders/amount-in-words.ts backend/src/job-orders/amount-in-words.spec.ts
git commit -m "feat(job-orders): write printout totals in words"
```

### Task 2: Print data and the form layout

**Files:**
- Create: `backend/src/job-orders/job-order-print.ts`
- Modify: `backend/src/job-orders/job-order-pdf.ts` (rewrite)
- Modify: `backend/src/job-orders/job-orders.controller.ts` (the `pdf` handler)
- Modify: `backend/src/job-orders/job-orders.module.ts` (provide `JobOrderPrintService`)
- Test: `backend/src/job-orders/job-order-pdf.spec.ts`, `backend/test/job-order-receipts.e2e-spec.ts` (replace the one-page test)

**Interfaces:**
- Consumes: `amountInWords` (Task 1).
- Produces:
  - `export interface PrintReceipt { fileName: string; uploadedBy: string; uploadedOn: string; kind: 'image' | 'pdf' | 'unreadable'; image?: string /* data URL */; pageCount: number }`
  - `export interface PrintData` holding the order (number, status, service type, dates, odometer, texts, notes), vehicle (plateNumber, brand, model, ownership, category, company), materials (lineNo, partCode | null, description, remarks | null, quantity, unit, unitPrice, lineTotal as strings), costs (materials, other, total as strings), signatories (`{ name: string; designation: string } | null` for requestedBy, approvedBy, completedBy, receivedBy), stamp (`{ label: string; date: string }`), qrUrl, printedBy, printedAt, and `receipts: PrintReceipt[]`.
  - `JobOrderPrintService.load(orderId: string): Promise<PrintData>`, injected with Prisma, `ClsService` (printer from `REQUEST_SESSION`), `appConfig.KEY`, and `FILE_STORAGE`. In this task receipts load as `kind: 'unreadable'` placeholders with `pageCount: 1`; Task 3 fills them in.
  - `export function buildJobOrderDocument(data: PrintData): TDocumentDefinitions` (pure).
  - `export const RECEIPT_FRAME = { x: 40, y: 150, width: 515.28, height: 640 }` in pdfmake points from the top-left.
  - `export async function renderJobOrderPdf(data: PrintData): Promise<Buffer>`.

- [ ] **Step 1: Write the failing unit tests for the builder** in `job-order-pdf.spec.ts`, with a `printData(overrides)` fixture. Search `JSON.stringify(buildJobOrderDocument(data))`:
  - contains `JO-2026-0137`, `[Company name]`, `Requested by`, `Approved by`, `Completed by`, `Noted by`, `Received by`, and `Forty-four thousand` for a total of `'44960.50'`;
  - has a `qr` node equal to `data.qrUrl`;
  - a material with `partCode: null, remarks: null` yields a row whose second and fourth cells are `'—'`;
  - signatories `approvedBy: null` and `completedBy: null` still produce all five labels, with blank names;
  - `cancelReason: 'Vehicle sold'` appears; with no notes, the Notes section is absent;
  - the footer function called as `footer(2, 5)` returns text containing `Page 2 of 5` and the printer's name;
  - three receipts produce three `pageReference` nodes and three `pageBreak: 'before'` receipt headings `Receipt 1 of 3`.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd backend && pnpm exec vitest run src/job-orders/job-order-pdf.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `buildJobOrderDocument` and `renderJobOrderPdf`** following mockup v5. Header via `header(currentPage)`: full on page 1 (company block, title, number, QR at 64 pt), slim after. Materials table `headerRows: 1`, `dontBreakRows: true`, columns `#, Part code, Material, Remarks, Qty, Unit, Unit price, Amount`, first cell of each row carrying `id: 'mat-<lineNo>'` (Task 2b uses it). Then the cost summary, notes, and signatures. Receipt pages: one stack per page with `pageBreak: 'before'`, heading, metadata, then the image (`fit: [RECEIPT_FRAME.width, RECEIPT_FRAME.height]`), an empty canvas rectangle at `absolutePosition: RECEIPT_FRAME` for each PDF page, or the placeholder text `This receipt couldn't be printed. Open it in Ignition to view it.`

- [ ] **Step 4: Implement `JobOrderPrintService.load`** with its own `include` (vehicle with `category`, `company` names; `jobTitle` and `role` on createdBy, submittedBy, approvedBy, completedBy; driver; materials with `sparePart.code`; receipts with file and uploader; the latest `JobOrderEvent` for the stamp date, falling back to `dateRequested`). Throw `NotFoundException` when the order is missing. Requested by is submittedBy, else createdBy.

- [ ] **Step 5: Wire the controller:** `pdf` calls `this.print.load(orderId)` and `renderJobOrderPdf(data)`; keep the decorators and headers.

- [ ] **Step 6: Replace the e2e one-page test** with `returns a multi-page A4 PDF with every material for a large order`: same order (100 materials, long complaint), same 401/403/404 checks; then `const doc = await PDFDocument.load(result.body)`; expect `doc.getPageCount()` > 1 and every page's `getSize()` to equal `{ width: 595.28, height: 841.89 }`.

- [ ] **Step 7: Run the unit and API tests**

Run: `cd backend && pnpm exec vitest run src/job-orders && pnpm run test:e2e -- job-order-receipts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add backend/src/job-orders backend/test/job-order-receipts.e2e-spec.ts
git commit -m "feat(job-orders): print job orders as a multi-page form"
```

### Task 2b: Page subtotals

pdfmake lays out the whole document before it draws headers and footers, so the subtotal goes in the footer band: no layout change, a single render.

**Files:**
- Modify: `backend/src/job-orders/job-order-pdf.ts`
- Test: `backend/src/job-orders/job-order-pdf.spec.ts`

**Interfaces:**
- Consumes: `buildJobOrderDocument`, `renderJobOrderPdf` (Task 2).
- Produces: `export function pageSubtotals(rowPages: ReadonlyMap<number, number>, materials: PrintData['materials']): Map<number, string>`, from line number → page to page → fixed-2 subtotal, only for pages the table continues from. `buildJobOrderDocument(data, rowPages?)` passes the map to the footer.

- [ ] **Step 1: Write the failing tests:** `pageSubtotals(new Map([[1, 1], [2, 1], [3, 2]]), three lines at '10.00', '2.50', '1.00')` returns `Map { 1 => '12.50' }` (no entry for the last page of the table); the footer called as `footer(1, 3)` with that map contains `Subtotal this page PHP 12.50` and `continued on page 2`.
- [ ] **Step 2: Run them to verify they fail.**
- [ ] **Step 3: Implement:** in `renderJobOrderPdf`, pass a `pageBreakBefore(node)` that records `node.id` (`mat-<lineNo>`) → `node.startPosition.pageNumber` into a map and always returns `false`; the footer reads `pageSubtotals(map, materials)` lazily. Sum with `Prisma.Decimal`.
- [ ] **Step 4: Run the tests to verify they pass.**
- [ ] **Step 5: Commit** `feat(job-orders): show page subtotals on long materials lists`.

### Task 3: Receipt pages

**Files:**
- Modify: `backend/package.json`, `backend/pnpm-lock.yaml` (add `pdf-lib@1.17.1`)
- Modify: `backend/src/job-orders/job-order-print.ts` (load receipts)
- Modify: `backend/src/job-orders/job-order-pdf.ts` (embed PDF pages)
- Test: `backend/test/job-order-receipts.e2e-spec.ts`

**Interfaces:**
- Consumes: `PrintReceipt`, `RECEIPT_FRAME`, `renderJobOrderPdf` (Task 2).
- Produces: `JobOrderPrintService.load` returns real receipts; `renderJobOrderPdf` returns the merged document.

- [ ] **Step 1: Install** `cd backend && pnpm add pdf-lib@1.17.1`. Confirm `pnpm install --frozen-lockfile` passes and pdf-lib asks for no build approval.

- [ ] **Step 2: Write the failing API tests** with helpers `jpeg(width, height, orientation?)` (sharp), `pdf(pages)` (pdf-lib, blank A4 pages), `zeroPagePdf()`, and `encryptedPdf()` (pdf-lib output with `/Encrypt 99 0 R` inserted into the trailer dictionary):
  - `prints JPG, PNG, and PDF receipts after the form in upload order`: attach a JPG, a 3-page PDF, and a PNG; the printout's page count equals the form-only page count plus 5.
  - `prints a placeholder page for an unreadable receipt`: attach `encryptedPdf()` and `zeroPagePdf()`; page count is form + 2 and the request returns 200.
  - `prints a rotated 4000x3000 photo on one page`: attach `jpeg(4000, 3000, 6)`; page count is form + 1.
  - `keeps a receipt on one page with a 255-character file name`.

- [ ] **Step 3: Run them to verify they fail.**

- [ ] **Step 4: Implement receipt loading** in `load`: read each file with `storage.open(storageKey)` one at a time into a Buffer. Images: `sharp(buffer).rotate().resize({ width: 1600, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 })`, as a data URL, `pageCount: 1`. PDFs: `PDFDocument.load(buffer)`; `pageCount` from `getPageCount()`; any error or zero pages becomes `kind: 'unreadable'`. Keep the loaded PDF bytes on an internal field for rendering, not in the builder's input.

- [ ] **Step 5: Implement embedding** in `renderJobOrderPdf`: after pdfmake renders, `PDFDocument.load` the result. Receipt pages are the last `sum(pageCount)` pages, in order. For each PDF receipt page, `embedPdf` the source, then `page.drawPage(embedded, ...)` scaled to fit `RECEIPT_FRAME`, centered, with y converted to pdf-lib's bottom-left origin (`841.89 - frame.y - drawnHeight`). Return `Buffer.from(await doc.save())`.

- [ ] **Step 6: Run the API tests to verify they pass**

Run: `cd backend && pnpm run test:e2e -- job-order-receipts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add backend/package.json backend/pnpm-lock.yaml backend/src/job-orders backend/test/job-order-receipts.e2e-spec.ts
git commit -m "feat(job-orders): print receipts after the job order form"
```

### Task 4: Docs and final checks

**Files:**
- Create: `docs/adr/0015-pdfmake-receipt-frames.md` (supersedes ADR-0014's assembly detail; ADR-0014's status becomes `Superseded by 0015` for that detail only)
- Modify via `sync-docs` check mode: PRD AC-23.5 (designation = job title, else role), `docs/test-plan.md` TC-PDF-01, `docs/api/api-spec.md` and `openapi.yaml` (the PDF description only), `docs/changes/332-job-order-printout.md`

- [ ] **Step 1:** Run the full checks in `backend/`: `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm exec vitest run`, `pnpm run test:e2e`, `pnpm run build`. Expected: all pass.
- [ ] **Step 2:** Manual print check: print a short and a long job order with receipts on A4 and save screenshots for the PR.
- [ ] **Step 3:** Merge `origin/development`, run `sync-docs` check mode, and commit `docs: sync docs for job order printout (#332)`.

## Docs impact

- PRD: clarify AC-23.5, designation = job title, else role.
- ADR: add ADR-0015, pdfmake draws all receipt-page text and pdf-lib only embeds PDF receipt pages into frames; supersedes that detail of ADR-0014.
- API spec and openapi.yaml: the `getJobOrderPdf` description says multi-page with receipts appended.
- Test plan: update TC-PDF-01; add TC-PDF-02 (receipts appended in order), TC-PDF-03 (unreadable receipt placeholder), TC-PDF-04 (amount in words).
- Change note: `docs/changes/332-job-order-printout.md`.
