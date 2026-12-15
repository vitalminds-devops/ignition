# Spare Parts and Stock Ledger API Implementation Plan

Deliver #35 (T-3.3) using the existing NestJS, Zod, Prisma, CASL, audit, and idempotency patterns. Follow US-33–US-35, BR-31–BR-32, the SparePart and StockMovement data models, the seven OpenAPI operations, UI flows §§4.13–4.14, and the referenced test-plan cases.

## Approval and dependency

- [ ] Obtain approval for this plan, the Prisma and SQL migration, isolated local migration testing, and the interim job-order behavior. Run `sync-docs` in plan mode once approved.
- [ ] The current schema has no `job_orders` table. #37 owns its creation. In #35, add nullable `jobOrderId` to the ledger, return 404 when a public issue request supplies a job-order ID, and return `jobOrder: null` on movements created by this issue. Add the restrictive foreign key, real lookup and response relation in #37. Implement `SparePartsService.issueForJobOrder(lines, tx)` in #35 for #38 to consume inside job order completion.

## Tests first

- [ ] Add failing API coverage in `backend/test/spare-parts.e2e-spec.ts` and `backend/test/stock-movements.e2e-spec.ts` for every applicable success, validation, permission, not-found, and business-rule case. Cover TC-33.1–TC-35.3, TC-BR-31, TC-IDEM-01, both roles in the access matrix, and unauthenticated requests.
- [ ] Test concurrent part creation, two-decimal ledger arithmetic, low-stock threshold equality, return limits scoped to a vehicle and part, three-way idempotency replay and conflict behavior as supported by the existing interceptor, and ten concurrent issues. Assert the ledger sum and the stock snapshot agree after rejected or racing transactions. Add a transaction test for the job-order helper, including rollback if any linked part is short.
- [ ] Verify tests fail for the missing feature before adding production code.

## Implement and verify

- [ ] Update `backend/prisma/schema.prisma` and add a migration under `backend/prisma/migrations/` for parts, ledger records, enums, code sequence, documented indexes, stock and sign checks, and restrictive references available in this task. Give the runtime role only read/insert access to the ledger. Keep test migrations on the isolated local database.
- [ ] Add `backend/src/spare-parts/` and `backend/src/stock-movements/` modules. Use strict request schemas and the shared validation, authentication, audit, and response helpers. Expose only the seven contracted operations. Filter and sort on the server, including database-side low-stock comparison and stable pagination.
- [ ] Serialize every stock change by locking the part row and use decimal arithmetic throughout. In the same transaction, validate active part and references, enforce the return balance and nonnegative stock, append the ledger row, update stock and latest receipt price as applicable, and record the audit event. Apply the existing idempotency interceptor. The job-order helper takes the caller’s transaction and locks parts in a stable order.
- [ ] Rerun the focused tests. Merge latest `development` before the pre-push checks. Run typecheck, lint, unit tests, build, full backend API tests, any affected browser specs, and `sync-docs` in check mode. #36 owns the part screens and their browser journeys.
- [ ] Open a Conventional Commit PR with `Closes #35` and verification evidence. Squash-merge only after every CI check succeeds and the merge state is CLEAN. Update local `development` and remove the task branch.

## Docs impact

- Add the approved interim job-order behavior to the readable API spec, OpenAPI, and data-model notes, including where the deferred foreign key is delivered.
- Document the standard 400 validation response for malformed UUIDs on the part detail and history routes if approved. Add the task change note for verification coverage. The PRD and office UI flows retain their milestone requirements.
