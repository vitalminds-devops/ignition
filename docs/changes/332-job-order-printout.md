# #332 Enhanced job order printout

- PRD: changed AC-23.5, designation is the job title, else the role; changed AC-23.6, the form no longer lists the receipts because they print after it; the signature block sits at the bottom of its page
- Tech design: the receipt pages library row also references ADR-0015
- ADR: added ADR-0015 (pdfmake lays out receipt pages; pdf-lib only embeds PDF receipts); ADR-0014's page assembly marked superseded. Release: add ADR-0015 to the ADR table in `docs/README.md`
- API spec: `GET /job-orders/{jobOrderId}/pdf` is multi-page with receipts appended (description only; no contract change)
- Test plan: updated AC-23.1, TC-23.1, TC-PDF-01; added AC-23.2 to AC-23.6 traceability, TC-23.2 to TC-23.6, TC-PDF-02, TC-PDF-03
- Tech design: the printout bundles Roboto Mono (SIL OFL 1.1, `backend/src/job-orders/fonts/`, copied to `dist` by `nest-cli.json`) for the JO number and part codes
