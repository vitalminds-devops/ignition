# ADR-0015 pdfmake lays out receipt pages; pdf-lib only embeds PDF receipts

Status — Accepted

Date — 2026-12-23

## Context

ADR-0014 adds pdf-lib to print job order receipts after the form, and has pdf-lib append the receipts and stamp their headers and "Page X of Y" footers. Planning #332 showed two costs of that: pdf-lib's standard fonts don't match the form's Roboto unless `@pdf-lib/fontkit` is added, and a receipt list on the form ("starts on page N", since dropped because the receipts print right after the form) would have needed a second render to learn the page numbers.

## Decision

pdfmake lays out every page of the printout, receipt pages included: the header, the "Receipt N of M" heading, the footer, photo receipts as images, and an empty frame at fixed coordinates for each page of a PDF receipt. After pdfmake renders, pdf-lib embeds each PDF receipt page into its frame and draws no text. pdf-lib reads each PDF receipt's page count before the layout so pdfmake can reserve the pages. Receipt pages are always the last pages, one per page, so their positions follow from the total page count. Supersedes the page assembly in ADR-0014's Decision; the choice of pdf-lib stands.

## Consequences

One font and one page numbering across the whole printout, and no fontkit dependency. pdfmake draws footers before its page-break hook runs, so a first layout pass of the form without receipts records where the material rows land (for the page subtotals) and the free space under the signatures (to pin them to the bottom of their page); the final render is the second. The frame coordinates are shared constants between the layout and the embedding step, and a receipt page's heading must never push its frame onto a second page.

## Alternatives considered

- ADR-0014 as written: pdf-lib appends pages and stamps text; needs fontkit for matching text and a second render for page references.
- Helvetica for receipt-page text: no extra dependency, but the footer and headings look different from the form.
