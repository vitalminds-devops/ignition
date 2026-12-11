# Report Preview API Implementation Plan

**Goal** Add a bounded preview for the existing Excel report selection.

**Approach** Add `GET /reports/{reportType}/preview` in the Reports controller. Share authorization, filter validation, and worksheet construction with the download path. In the service, request up to 21 rows per worksheet and return up to 20 with a `hasMore` flag. Use the usual JSON envelope and include the applied dates and vehicle.

1. Update the API contract and test plan.
2. Add failing API tests in `backend/test/reports.e2e-spec.ts` for worksheet order, sample limits, filtering, access, masking, and audit behavior.
3. Implement the route in `reports.controller.ts` and retrieval in `reports.service.ts`.
4. Run the report API suite, backend unit tests, typecheck, lint, and build.

**Docs impact** API spec and OpenAPI add the preview route. Test plan adds TC-RPT-02 and TC-RPT-03. Record the changes in the issue change note.
