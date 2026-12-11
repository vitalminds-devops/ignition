# 0008. PDF.js for compliance document previews

- **Status:** Accepted
- **Date:** 2026-12-05

Compliance PDFs need an in-app viewer on desktop and mobile. The dev approved PDF.js on 2026-12-05 for issue #151. Load it only when a PDF preview opens and render locally in the browser. Read original bytes through the private file endpoint described in ADR-0004. This keeps authentication and owner checks in the API and avoids relying on the browser's built-in PDF viewer.
