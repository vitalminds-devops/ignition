# Compliance document preview implementation plan

1. Update the approved UI flow and test plan, and record the PDF.js decision.
2. Add a focused regression test for the Compliance row controls and extend J5 to cover a real PDF and the original download.
3. Add a document dialog using the existing shadcn primitives, authenticated image preview, and a lazy PDF.js renderer with page navigation and error handling.
4. Run the focused tests, frontend lint, typecheck, build, and J5 where the local test stack is available.

## Docs impact

UI flows cover the two row actions and the preview dialog. The test plan extends TC-12.2 and adds TC-12.3 and TC-12.4. Tech design records the new dependency in ADR-0008. The approved PRD and file API contract already cover this approach.
