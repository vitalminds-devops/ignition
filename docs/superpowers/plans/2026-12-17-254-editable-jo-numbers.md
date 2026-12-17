# #254 Editable job order numbers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Officers can set the JO sequence on create and change it later on any job order, with automatic numbers continuing after the highest one and every change audited.

**Architecture:** Backend: an optional `numberSeq` on create and a new `POST /job-orders/{jobOrderId}/number` action, both raising the per-year `document_counters` row with `GREATEST` in the request's audited transaction; duplicates are caught as Prisma `P2002` and returned as 409 `CONFLICT` on `numberSeq`. `allowedActions` gains `changeNumber`. Frontend: an optional JO number field on the New job order form and a Change JO number Dialog on the detail page with its tutorial.

**Tech Stack:** NestJS 12 + Prisma 7 + PostgreSQL, Zod, Vitest + supertest e2e; Next.js App Router, react-hook-form, shadcn/ui, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-17-254-editable-jo-numbers-design.md`

## Global Constraints
- No schema change or migration. Use `job_orders.number`, `number_year`, `number_seq` and the existing unique `(number_year, number_seq)` index.
- Number format `JO-{YYYY}-{NNNN}`: `'JO-' + year + '-' + String(seq).padStart(4, '0')`. Year = first 4 chars of the job order's `dateRequested` (on change: the stored `dateRequested`, formatted as the Manila date the code already uses).
- `numberSeq`: integer 1 to 9999.
- Duplicate message, exact: `This JO number is already in use.` → 409 `CONFLICT`, `details: [{ field: 'numberSeq', message }]`.
- Change permission: `@Can('update', 'JobOrder')`. Audit action: `job_order.number_changed`. Allowed action name: `changeNumber`.
- Change touches only `number`, `numberYear`, `numberSeq`: no status, approval, event, or cost change.
- Backend tests use years not used elsewhere (2061 to 2064) to stay isolated in the shared test database.

## Review Focus
- **Hand number above the counter, then automatic create** → next is hand + 1 (AC-17.6). Task 1 test.
- **Hand number below the counter** (counter 5, enter 0003 unused) → accepted, counter stays 5, next automatic is 0006. Task 1 test.
- **Change after the date requested moved to another year** → number takes the new year, and that year's counter is raised. Task 2 test.
- **Duplicate leaves nothing behind**: on 409 the counter row isn't raised and no audit row is written (whole transaction rolls back). Task 1 and Task 2 tests assert the next automatic number is unchanged.
- **`numberSeq` 0, 10000, "12", 1.5** → 400 validation. Task 1 test.

---

### Task 1: Backend: optional sequence on create

**Files:**
- Modify: `backend/src/job-orders/job-orders.schemas.ts`
- Modify: `backend/src/job-orders/job-orders.service.ts`
- Test: `backend/test/job-orders.e2e-spec.ts`

**Interfaces:**
- Produces: `numberSeqSchema = z.number().int().min(1).max(9999)` (exported from `job-orders.schemas.ts`); `orderCreateSchema` gains `numberSeq: numberSeqSchema.optional()` (create only, not in `orderUpdateSchema`).
- Produces (module-private in `job-orders.service.ts`): `raiseOrderCounter(tx: Tx, year: number, seq: number): Promise<void>` (upsert row, `SET last_value = GREATEST(last_value, ${seq})`); `formatOrderNumber(year: number, seq: number): string`; `saveNumber<T>(write: () => Promise<T>): Promise<T>` translating `P2002` to the 409 above (same shape as `saveName` in `backend/src/vendors/vendors.service.ts`).

- [ ] **Step 1: Write the failing tests** in `job-orders.e2e-spec.ts`:
  - `it('numbers a job order from an entered sequence and continues automatic numbers after it (AC-17.4, AC-17.6)')`: year 2061. Create with `numberSeq: 137` → `number === 'JO-2061-0137'`; create without → `'JO-2061-0138'`; create with `numberSeq: 3` → `'JO-2061-0003'`; create without → `'JO-2061-0139'`.
  - `it('refuses a sequence already used that year without consuming a number')`: year 2062. Create with `numberSeq: 50`; again with `numberSeq: 50` → 409, `errorOf(body)` matches `{ code: 'CONFLICT', details: [{ field: 'numberSeq', message: 'This JO number is already in use.' }] }`; next automatic → `'JO-2062-0051'`.
  - `it('rejects an invalid sequence')`: `numberSeq` of `0`, `10000`, `'12'`, `1.5` each → 400.
- [ ] **Step 2: Run** `cd backend && pnpm run test:e2e -- job-orders.e2e-spec.ts`. Expected: the three new tests FAIL (unknown key `numberSeq` → 400 for the first two).
- [ ] **Step 3: Implement.** Add the schema field. In `create`, take `numberSeq` out of the input; when given, call `raiseOrderCounter` and use it; otherwise keep `nextOrderNumber`. Build `number` with `formatOrderNumber`. Wrap the `tx.jobOrder.create` in `saveNumber`. Refactor `nextOrderNumber` to share the upsert with `raiseOrderCounter` only if that keeps the code shorter.
- [ ] **Step 4: Run** the same command. Expected: all tests in the file PASS, including `creates twenty concurrent consecutive draft orders…` (TC-NUM-01) and `restarts numbering each year` (TC-BR-19).
- [ ] **Step 5: Commit** `feat(job-orders): accept an entered sequence on create`.

### Task 2: Backend: Change JO number action

**Files:**
- Modify: `backend/src/job-orders/job-orders.schemas.ts`, `job-orders.service.ts`, `job-orders.controller.ts`, `job-order-transitions.ts`
- Test: `backend/test/job-orders.e2e-spec.ts`, `backend/src/job-orders/job-order-transitions.spec.ts`, and every existing `allowedActions` expectation in `backend/test/job-order-lifecycle.e2e-spec.ts`, `job-order-receipts.e2e-spec.ts`, `job-orders.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 1's `numberSeqSchema`, `raiseOrderCounter`, `formatOrderNumber`, `saveNumber`.
- Produces: `changeNumberSchema = z.strictObject({ numberSeq: numberSeqSchema })`, type `ChangeNumber`; `JobOrdersService.changeNumber(id: string, input: ChangeNumber): Promise<AuditedResult<ReturnType<typeof detailView>>>`; controller route `POST :jobOrderId/number`, `@HttpCode(200)`, `@Can('update', 'JobOrder')`, `@Audit('job_order.number_changed')`; `allowedOrderActions` includes `'changeNumber'` whenever `ability.can('update', 'JobOrder')`, for every status (Cancelled: `['changeNumber']`; Completed: `['changeNumber', 'attachReceipt']`; others: after `'update'`).

- [ ] **Step 1: Write the failing tests** in `job-orders.e2e-spec.ts`:
  - `it('changes only the number on any status and audits old and new (AC-17.5)')`: year 2063. Create two orders; drive one to COMPLETED and one to CANCELLED through the existing lifecycle routes (use the helpers the lifecycle spec uses). For each: `POST …/number { numberSeq: 900 + i }` → 200, `number` updated, `status`, `approvedBy`, `approvedAt` equal to before. The latest `auditLog` row for the entity has `action: 'job_order.number_changed'` and `changes` holding the old and new `number`. Next automatic create in 2063 → after 0901.
  - `it('refuses a duplicate number on change')`: 409 with the exact detail from Global Constraints; the order's number is unchanged.
  - `it('uses the year of the current date requested')`: create on `2061-…`, PATCH `dateRequested` to `2064-01-01`, change to 7 → `'JO-2064-0007'`; next automatic in 2064 → `'JO-2064-0008'`.
  - Extend `validates the four routes and enforces office authorization`: `POST …/number` → 401 unauthenticated, 403 Fleet Officer and Viewer, 400 on `{}` as Admin, 404 on an unknown id.
  - In `job-order-transitions.spec.ts`: `allowedOrderActions` returns `['changeNumber']` for CANCELLED and `['changeNumber', 'attachReceipt']` for COMPLETED with edit rights, `[]` for both without.
- [ ] **Step 2: Run** `cd backend && pnpm run test:e2e -- job-orders.e2e-spec.ts` and `pnpm exec vitest run src/job-orders`. Expected: the new tests FAIL (404 route; missing `changeNumber`).
- [ ] **Step 3: Implement.** `changeNumber`: `const tx = this.audit.getTransaction()`, lock with `SELECT … FOR UPDATE` like `update`, `find`, year from `before.dateRequested`, `raiseOrderCounter`, `saveNumber(() => tx.jobOrder.update({ where: { id }, data: { number, numberYear, numberSeq }, include: detailInclude }))`, `return this.audited(after, before)`. Update `allowedOrderActions` as in Interfaces.
- [ ] **Step 4: Update existing `allowedActions` expectations** across the three e2e files to include `'changeNumber'` (it is the only change in them).
- [ ] **Step 5: Run** `pnpm exec vitest run`, `pnpm run test:e2e`, `pnpm exec tsc --noEmit`, `pnpm run lint`. Expected: all PASS.
- [ ] **Step 6: Commit** `feat(job-orders): add the change jo number action`.

### Task 3: Frontend: optional JO number on the New job order form

**Files:**
- Modify: `frontend/src/features/job-orders/schemas.ts`, `job-order-form.tsx`
- Test: `frontend/src/features/job-orders/job-order-form.test.tsx`

**Interfaces:**
- Produces: `jobOrderFormSchema` gains `numberSeq: z.string().trim().regex(/^\d{0,4}$/, 'Use up to 4 digits.')` (empty = automatic); `formDefaults` sets `''`; `jobOrderPayload` omits it when empty and sends `Number(value)` otherwise; it's create-only (add to `EDIT_ONLY`'s opposite: never sent on edit, never rendered on edit). `FIELDS` includes `'numberSeq'` so the 409 detail lands on it through `showFormError`.

- [ ] **Step 1: Write the failing tests**:
  - `it('sends an entered JO number as numberSeq and omits a blank one')`: payload has `numberSeq: 137` for `'0137'`; no `numberSeq` key for `''`.
  - `it('shows a duplicate JO number on the field')`: request rejects with `ApiError` 409 `CONFLICT`, details `[{ field: 'numberSeq', message: 'This JO number is already in use.' }]` → the message is shown next to the JO number input.
  - `it('hides the JO number field when editing')`.
- [ ] **Step 2: Run** `cd frontend && pnpm exec vitest run src/features/job-orders/job-order-form.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the field in `RequestSection`, next to Date requested, only when there's no `order`: label `JO number`, `optional`, a `JO-{YYYY}-` prefix from the current date requested's year, numeric input, placeholder `Next number`, hint `Leave blank for the next number.`. Use the existing form inputs in `@/components/forms`.
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add the optional jo number to the new job order form`.

### Task 4: Frontend: Change JO number Dialog and tutorial

**Files:**
- Create: `frontend/src/features/job-orders/change-number-dialog.tsx`
- Modify: `frontend/src/features/job-orders/job-order-actions.tsx` (button in `JobOrderActions` only), `frontend/src/features/job-orders/test-fixtures.ts` if it lists `allowedActions`
- Test: `frontend/src/features/job-orders/job-order-actions.test.tsx`, `frontend/src/features/tutorials/job-order-tutorials.test.tsx`

**Interfaces:**
- Produces: `ChangeNumberDialog({ order, csrfToken, onClose }: { order: JobOrder; csrfToken: string; onClose: () => void }): JSX.Element`. It `POST`s `jobOrderUrl(order.id) + '/number'` with `{ numberSeq }` through `getBrowserApi().request`, toasts `` `${updated.number} saved.` ``, invalidates `jobOrderKeys.all`, closes. A 409 shows its detail message under the field and keeps the Dialog open (unlike `useTransition`'s 409 toast). Tutorial id `action:job-order.change-number` with steps on `transition-field` and `transition-confirm`, same shape as `dialogTutorial`.
- Button: label `Change JO number`, `data-tour="job-order-changeNumber"`, rendered only when `order.allowedActions` includes `'changeNumber'`.

- [ ] **Step 1: Write the failing tests** in `job-order-actions.test.tsx`:
  - `it('shows Change JO number only when allowed, including on a cancelled order')`.
  - `it('changes the JO number and refreshes the job order')`: enters `0137`, request called with `'/job-orders/jo-1/number'` and `{ numberSeq: 137 }`.
  - `it('shows a duplicate JO number in the dialog and keeps it open')`.
  - `it('asks for a sequence')`: empty → `Enter a JO number.`; `12345` → `Use up to 4 digits.`.
  - In `job-order-tutorials.test.tsx`: the dialog's tutorial `action:job-order.change-number` runs on first open (follow the existing hold/cancel case).
- [ ] **Step 2: Run** `pnpm exec vitest run src/features/job-orders src/features/tutorials`. Expected: FAIL.
- [ ] **Step 3: Implement** the dialog (layout follows `TransitionDialog`: `Dialog`, `DialogContent size="sm"`, `Tutorial`, `TutorialReplayLink`, `FormField`, footer `Go back` / `Change JO number`), prefilled with the current sequence (last 4 chars of `order.number`), with the `JO-{YYYY}-` prefix from `order.dateRequested`. Description: `Only the number changes. The status and approval stay the same.`
- [ ] **Step 4: Run** `pnpm exec vitest run`, `pnpm exec tsc --noEmit`, `pnpm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add the change jo number dialog`.

### Task 5: Docs and final checks

- [ ] **Step 1:** Run `sync-docs` in `plan` mode at the start (before Task 1) and `check` mode here, applying the Docs impact below.
- [ ] **Step 2:** Merge `origin/development` into the branch, then run, in each app: `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm exec vitest run`, `pnpm run build`; backend `pnpm run test:e2e`; frontend `pnpm exec playwright test` for the job order specs (`e2e/` files touching job orders). Expected: all PASS.
- [ ] **Step 3: Commit** `docs(job-orders): document editable jo numbers`.

## Docs impact
- API (`docs/api/api-spec.md`, `docs/api/openapi.yaml`): `createJobOrder` gains optional `numberSeq` (integer 1 to 9999) and the 409 `CONFLICT` response; add `changeJobOrderNumber` `POST /job-orders/{jobOrderId}/number` (body `{ numberSeq }`, 200 job order detail, 400, 401, 403, 404, 409); `allowedActions` adds `changeNumber`.
- UI flows (`docs/ui-flows.md`): New job order form gets the optional JO number field; job order detail gets the Change JO number action and Dialog; its tutorial.
- Test plan (`docs/test-plan.md`): update TC-17.1 (optional sequence), TC-BR-19 (number may be entered on create and changed by the action, still not through update), TC-NUM-01 unchanged in intent; add TC-17.4, TC-17.5, TC-17.6 and an access check for `changeJobOrderNumber`.
- Change note: `docs/changes/254-editable-jo-numbers.md`.
- PRD, tech design, data model: none (already updated by the 2026-12-17 change request).
