---
name: test-plan
description: "Write or update the test plan, docs/test-plan.md: strategy, unit, API and E2E scope, test cases mapped to PRD acceptance criteria, access-control checks, test data, and environments. Use for /test-plan, as step 7 of /plan-project, or when scope changes."
argument-hint: "[area to add or change]"
---

# Test plan

Request: $ARGUMENTS

## Branch
- Inside `/plan-project` or `/change-request`: stay on their branch.
- On its own: set up `docs/test-plan-{YYYY-MM-DD}` first, as described in `git-conventions.md` (Docs branches).
- Never inside a task branch: tasks update the docs through `sync-docs`.

## Read first
- `docs/prd.md`, `docs/tech-design.md`, `docs/api/api-spec.md`, and `docs/ui-flows.md` (all should be Approved), `.claude/rules/testing.md`, and `docs/test-plan.md` if it exists.

## Ask only what's missing
At most 4 questions at a time:
- Who runs UAT on staging and who signs off.
- The journeys that must never break (these become Playwright tests).
- Performance or load targets from the NFRs and whether they need a load test.
- Test accounts and data constraints; browsers and devices to cover.

## Write
Write `docs/test-plan.md` from [template.md](template.md):
- A coverage matrix: every acceptance criterion (AC-xx.x) maps to at least one test case at the right level (unit, API, or E2E).
- API test cases per endpoint: success, validation errors, 401 and 403, not found, and each business rule.
- An access-control matrix: every endpoint and page against every role, plus the ownership, scope, field, and tenant cases the permission rules have.
- E2E only for critical journeys; keep the suite small and stable.
- Test data from factories and seeds, with test accounts per role and fake data only.
- Environments with entry and exit criteria: local and CI, staging (UAT), production (smoke tests).
- A verification method for each NFR.

## Review
- Check that no acceptance criterion lacks a test, every role is tested for access control, and every NFR has a verification method.
- Summarize the test counts by level, the critical journeys, and open questions, and ask for approval.
- On approval, set Status: Approved and update `docs/README.md`.
