---
paths:
  - "backend/**"
  - "frontend/**"
  - "docs/test-plan.md"
---

<!-- Team standard · v1.3 · 2026-11 -->

# Testing standards

## What needs tests
- New or changed business logic: services, utils, validation, data mapping, permission checks.
- Every API endpoint: success, validation error, 401/403, not found, and each business rule.
- Bug fixes: a test that fails without the fix.
- Critical user journeys from the test plan: Playwright.
- Trivial UI, markup, styling, and config-only changes may skip tests.
- Every PRD acceptance criterion (AC-xx.x) maps to at least one test (`docs/test-plan.md`).

## Where tests live
| Kind | Tool | Location | Command (in the app folder) |
|---|---|---|---|
| Backend unit | Vitest | next to the code, `*.spec.ts` | `pnpm exec vitest run` |
| Backend API | Vitest + Supertest + test PostgreSQL | `backend/test/**/*.e2e-spec.ts` | `pnpm run test:e2e` |
| Frontend unit and component | Vitest + Testing Library | next to the code, `*.test.ts(x)` | `pnpm exec vitest run` |
| End-to-end | Playwright | `frontend/e2e/**/*.spec.ts` | `pnpm exec playwright test` |

- The frontend Vitest config excludes `e2e/**` so Playwright specs don't run under Vitest.
- Framework-specific test setup, such as decorator support or server-rendered components, is in the stack pack.

## How to write them
- Name tests by behavior: `it('returns 404 when the order belongs to another user')`.
- Arrange, act, assert. One behavior per test and no logic (loops, ifs) inside tests.
- Build test data with factories (`test/factories/`) and fake values. No shared mutable state between tests.
- Deterministic: fake timers for dates, fixed seeds for randomness, no real network calls.
- Assert outcomes (return values, HTTP responses, database state, what the user sees), not internal calls, unless the call is the behavior (e.g. "sends an email").

## Backend
- Unit tests mock at the boundary: the Prisma client, external HTTP clients, email and SMS. Never mock the class under test.
- API tests run against a dedicated test database (its own container or database, never dev or shared), reset by the project's test script. Run them only through `pnpm run test:e2e`.
- Permissions get their own tests: a matrix per subject, plus 401, 403, 404, field, and tenant cases per endpoint (`authorization.md`).

## Frontend
- Query elements by role, label, or text (`getByRole`, `getByLabelText`); `data-testid` only as a last resort. Interact through `@testing-library/user-event`.
- Mock the API at the API-client or network level. Test the loading, empty, error, and success states.

## Playwright
- Critical journeys only; keep the suite fast and stable.
- Web-first assertions (`await expect(locator).toBeVisible()`), never fixed sleeps.
- Each test creates its own data or uses seeded test accounts per role; tests never depend on each other.

## Flaky and skipped tests
- Fix flaky tests, or quarantine them with an issue link and the dev's OK. Never `.skip`, `.only`, or delete a failing test to get green.

## Coverage
- Aim for at least 80% line coverage on backend services and shared utils. Coverage is a signal, not the goal: no assertion-free tests written to raise the number.
