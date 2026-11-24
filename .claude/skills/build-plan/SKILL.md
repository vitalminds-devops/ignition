---
name: build-plan
description: "Write or update the build plan, docs/build-plan.md: milestones and small ordered tasks with dependencies, acceptance criteria, and links to the specs, ready to become GitHub issues. Use for sprint planning or any change to the task list, e.g. \"let's do sprint planning\", \"add the planning issues\", or \"move T-3.4 to M4\"; when a change request's approval arrives; and as step 8 of plan-project. Never inside a task branch. Also runs as /build-plan."
argument-hint: "[scope or changes]"
allowed-tools:
  - "Bash(gh auth status)"
  - "Bash(gh issue list *)"
  - "Bash(git status *)"
  - "Bash(git fetch *)"
  - "Bash(git branch --list *)"
  - "Bash(git branch -r --list *)"
---

# Build plan

Request: $ARGUMENTS

## When it runs
- During `/plan-project` (step 8), and afterwards by anyone, usually the lead: at sprint planning, to add issues labeled `planning` and adjust milestones, and when a client change request is approved. `/change-request` follows these rules when it adds tasks.
- Started from plain words, confirm in one line first, e.g. "Start sprint planning?"
- When a change request's approval arrives: set the PRD's Status to Approved, with a change-log line naming who agreed and when, then add that request's tasks.
- Never inside a task branch. Tasks don't edit the build plan, so parallel features can't overwrite each other's plans.

## Branch
- Inside `/plan-project` or `/change-request`: stay on their branch.
- On its own: set up `docs/sprint-planning-{YYYY-MM-DD}` before reading anything, as described in `git-conventions.md` (Docs branches). It starts from the latest `development`, so you plan from the current build plan.

## Read first
- All project docs, which should be Approved: `docs/prd.md`, `docs/tech-design.md`, `docs/data-model.md`, `docs/api/api-spec.md`, `docs/ui-flows.md`, `docs/test-plan.md`. Also `docs/build-plan.md` if it exists.

## Ask only what's missing
At most 4 questions at a time:
- Team size, and who works on backend, frontend, and infrastructure.
- Target dates or sprint length.
- How to slice releases (a thin end-to-end skeleton first, or feature by feature), and anything that must ship first.

## Issues labeled `planning`
New work found during tasks arrives as open issues labeled `planning`.
- List them with `gh issue list --label planning --state open --json number,title,body` if `gh` is logged in; otherwise ask the dev for the numbers.
- For each one the dev accepts, add a task as usual and put that issue's number in its Issue column, e.g. `#40`. `/github-issues` then links the existing issue instead of creating a duplicate.
- Leave rejected ones alone; the dev closes them with a comment.
- Ones the dev wants to decide later stay open with their label and come back at the next sprint planning.

## Plan
- **M0 Foundation:** repo and branches (`development`, `staging`, `main`, protection rules, `development` as the default branch); backend and frontend scaffolds per the active stack packs; Prisma and PostgreSQL; Docker Compose for local and servers; CI (lint, typecheck, tests, build); health checks and logging; request context, response interceptor, and error filter; auth and CASL authorization (ability factory, route permission checks, `/auth/me`).
- **Feature milestones:** each delivers a usable vertical slice (backend, frontend, and tests) of PRD features, ordered by dependency and value.
- **Last milestone:** hardening and release: NFR verification, UAT on staging, deploy and backup runbooks, production release.
- **Tasks:** ID `T-{milestone}.{n}` (e.g. `T-1.3`); one PR each, about half a day to two days of work; area (backend, frontend, infra, docs); dependencies; references (stories and ACs, endpoints, pages, entities, test cases); acceptance criteria; definition of done.
- Every endpoint, page, entity, and test case in the specs appears in at least one task.

## Write
Write `docs/build-plan.md` from [template.md](template.md). Leave the Issue column empty for new tasks; `/github-issues` fills it in. A task made from a `planning` issue keeps that issue's number.

## Review
- Check coverage (list anything from the specs that no task covers) and order (no task depends on a later task).
- Summarize the milestones, task counts, and critical path, and ask for approval.
- On approval, set Status: Approved and update `docs/README.md`.
- On its own: commit `docs: update build plan for sprint planning {YYYY-MM-DD}`, and offer to push it and open the PR into `development`. Tell the dev: once it's merged, say so, and Claude links the planning issues and creates issues for any other new tasks (`github-issues`).
