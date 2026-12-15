# Vendors and Mechanics API Implementation Plan

Implement issue #33 (T-3.1) using the existing NestJS, Zod, Prisma, PostgreSQL, CASL, and audit patterns. The governing requirements are US-36, BR-33, the Vendor and Mechanic data model sections, the eight contracted operations, UI flows §4.15, and TC-36.1–TC-36.3 and the API access matrix.

## Approval

- [ ] Obtain approval for this plan and for creating, editing, and running the migration on an isolated local test database. Then run `sync-docs` in plan mode before implementation. Use Superpowers executing-plans and test-driven-development.

## Tests first

- [ ] Add `backend/test/vendors-mechanics.e2e-spec.ts` using the existing API test harness. Cover successful list, create, get, and patch for both resources, contract validation including UUIDs and list parameters, 401 on every operation, role-based 403 on reads and writes, and 404 on get and patch for unknown IDs. Exercise CSRF for authenticated writes.
- [ ] Cover TC-36.1 with generated distinct vendor codes, case-insensitive and trimmed name conflicts on create and rename, an unchanged-name edit, and competing creates that yield one success and one 409 with a `name` field detail. Verify that generated codes stay stable on edits.
- [ ] Cover TC-36.2 with required mechanic names, nullable optional fields, and accepted local mobile numbers returned in E.164. Verify that two mechanics can share a name.
- [ ] Cover TC-36.3 and BR-33 by deactivating and reactivating both resources. Verify that active-only lists exclude deactivated records, record URLs still resolve, and DELETE is unavailable. Cover search, supported sorting, stable pagination, and audit entries for successful writes.
- [ ] Run the focused E2E file against the isolated test database and verify it fails because the endpoints are missing.

## Implement and verify

- [ ] Update `backend/prisma/schema.prisma` and add the migration under `backend/prisma/migrations/`. Use the documented columns, defaults, timestamps, and mechanic index. Generate vendor codes in PostgreSQL with `vendor_code_seq` and a four-digit minimum width. Enforce uniqueness for code and normalized vendor name in the database. Generate the Prisma client and apply the migration only to the isolated test database.
- [ ] Add controllers, services, and Zod schemas under `backend/src/vendors/` and `backend/src/mechanics/` and wire their modules into `backend/src/app.module.ts`. Use the existing request guards and CASL rules, the standard paginated response, and transactional audit writes. Keep internal `nameKey` out of the response. Use the database uniqueness error for concurrent vendor name conflicts.
- [ ] Run the focused E2E file again. Before pushing, merge the latest `development` into the feature branch and run typecheck, lint, unit tests, build, backend API tests, and `sync-docs` in check mode. Record the Playwright scope. The maintenance pages and their browser flows are delivered in #34.
- [ ] Open a Conventional Commit PR into `development` with `Closes #33`, test results, and the browser evidence available for this API-only change. Require every CI check to pass and merge state to be CLEAN before squash-merging. Switch back to `development`, pull, and remove the task branch after merge.

## Docs impact

The PRD, data model, API spec and OpenAPI, UI flows, and test plan already describe this task. Record implementation and coverage in `docs/changes/33-vendors-mechanics-api.md` through `sync-docs`. If implementation requires a contract or requirement change, bring the discrepancy back for a decision before changing either the implementation or the governing docs.
