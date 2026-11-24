---
name: prd
description: "Write or update the product requirements document, docs/prd.md, by interviewing the dev about goals, users, scope, user stories with acceptance criteria, and non-functional requirements. Use for /prd, as step 2 of /plan-project, or when product scope changes."
argument-hint: "[what to add or change]"
---

# PRD

Request: $ARGUMENTS

## Branch
- Inside `/plan-project` or `/change-request`: stay on their branch.
- On its own: set up `docs/prd-{YYYY-MM-DD}` first, as described in `git-conventions.md` (Docs branches).
- Never inside a task branch: tasks update the docs through `sync-docs`.

## Read first
- `docs/README.md` (project brief), the client notes it lists under Sources (`docs/inputs/`), and `docs/prd.md` if it exists.
- When updating an existing PRD: change only what's asked, bump the version, set Status back to Draft, and add a change-log line.

## Interview
Ask at most 4 questions at a time. Skip what the brief, the client notes, or the existing doc already answers, and propose likely answers for the dev to confirm.
1. **Goals:** the outcome for the business and for users; 2 to 4 measurable success metrics.
2. **Roles:** each user role, what it needs to do, and what it must not see or do.
3. **Scope:** first-release features, later features, and what's explicitly out of scope.
4. **Per feature:** the main user stories, business rules, edge cases, and what users see when something fails.
5. **Non-functional:** expected users and data volume, response times, availability, personal or financial data, audit needs, devices and browsers, accessibility, languages.
6. **Dependencies:** integrations, existing systems, deadlines, compliance.

## Write
Write `docs/prd.md` from [template.md](template.md).
- Use IDs throughout: features `F1`, stories `US-01`, acceptance criteria `AC-01.1`, business rules `BR-01`, non-functional requirements `NFR-01`. Later docs reference these IDs.
- Acceptance criteria are testable Given/When/Then statements.
- Describe what and why, not how: no tables, endpoints, or components.
- Label assumptions "Assumption:" and put unresolved items in Open questions.

## Review
- Check that every must-have from the brief has stories, every story has acceptance criteria, every role appears in at least one story, and NFRs have measurable targets where possible.
- Show a short summary (features, number of stories, key rules, risks, open questions) and ask for approval or changes.
- On approval, set Status: Approved and update the PRD row in `docs/README.md` (create the index from `.claude/skills/plan-project/docs-index-template.md` if it's missing).
