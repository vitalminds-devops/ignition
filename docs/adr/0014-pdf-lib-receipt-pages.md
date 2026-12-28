# ADR-0014 pdf-lib for receipt pages in the job order printout

Status — Accepted; the page assembly in the second paragraph of the Decision is superseded by [ADR-0015](0015-pdfmake-receipt-frames.md)

Date — 2026-12-23

## Context

The job order printout must include the attached receipts after the form (PRD AC-23.6). Receipts are JPG, PNG, or PDF files of up to 5 MB, at most 10 per upload, kept in private storage (ADR-0004). pdfmake builds the form and can place JPG and PNG images, but it can't insert pages from an existing PDF.

## Decision

Keep pdfmake for the form. Add `pdf-lib` to the backend to assemble the final document: load the pdfmake output, then append each receipt in upload order. PDF receipts have their pages copied in. JPG and PNG receipts go through `sharp` first, which applies the EXIF orientation and downsizes large photos, and are drawn scaled to fit an A4 page. pdf-lib then stamps the receipt pages with the same header and "Page X of Y" footer as the form, so the page count covers the whole printout.

A receipt pdf-lib can't load, such as an encrypted or damaged PDF, becomes one page naming the file and saying it couldn't be printed. The rest of the printout still prints. The API reads receipts through the file storage service, so access stays behind the job order's existing permission check.

## Consequences

One new production dependency, pure JavaScript with no install scripts. Its last release is 1.17.1 (2021); it's stable and widely used, and the maintained fork `@cantoo/pdf-lib` is the fallback if a fix is needed. A printout with many large PDF receipts takes longer and uses more memory; the receipt size limit bounds it.

## Alternatives considered

- Images only, with PDF receipts listed by name: no new dependency, but PDF receipts, often the official invoices, wouldn't print.
- An HTML-to-PDF service in headless Chromium: handles layout and merging, but adds a container and is far heavier than the need.
- Rasterizing PDF receipts to images: needs a native renderer and loses text quality.
