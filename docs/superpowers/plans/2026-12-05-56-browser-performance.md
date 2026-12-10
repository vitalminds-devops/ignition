# Cross-browser and mobile performance implementation plan

> Use superpowers:executing-plans to implement and verify each step in the issue branch.

**Goal** — Exercise J1–J9 across three browser engines and enforce the mobile checklist budget.

**Spec** — [Issue #56 design](../specs/2026-12-05-56-browser-performance-design.md) and test plan §§5–6.

- [x] List the full browser test selection and confirm Firefox and WebKit currently reach only the smoke test. Update `frontend/playwright.config.ts` to select browser groups and confirm each full group reaches J1–J9.
- [x] Configure `.github/workflows/playwright.yml` to run the browser groups and the performance project with isolated seed state. Keep the regular PR device set.
- [x] Extend `frontend/e2e/driver-trip.spec.ts` with the Pixel 7 performance path. Measure to the first successful selection, assert elapsed time below 3000 ms, and inspect the actual saved photo for its dimensions and the upload response for its byte count.
- [x] Verify that detailed camera photos fit the budget. If default JPEG encoding exceeds 400,000 bytes, retry at reduced quality before reducing dimensions. Cover the fallback in `frontend/src/components/forms/file-upload.test.ts`.
- [x] Reproduce and fix failures in the built-app browser runs. Verify frontend typecheck, lint, unit tests, and build, then run the browser groups against the built apps.

The browser runs exposed a Firefox ARIA reflection crash in axe and WebKit failures around native attachment downloads and picker transitions. Keep the existing axe rules, use the API attachment header for authenticated downloads, and wait for picker transitions before the next interaction.

## Docs impact

Update `docs/test-plan.md` §§5–6 and the frontend test commands. Document the camera photo budget in the tech design and UI flows. Record the changes in `docs/changes/56-browser-performance.md`.
