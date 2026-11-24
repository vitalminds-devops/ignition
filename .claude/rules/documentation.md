---
paths:
  - "docs/**"
  - "**/README.md"
---

<!-- Team standard · v1.5 · 2026-11 -->

# Documentation and ADRs

## Where docs live
- `docs/README.md`: index of the project's docs and their status.
- Project docs from `/plan-project`: `prd.md`, `tech-design.md`, `data-model.md`, `api/api-spec.md` and `api/openapi.yaml`, `ui-flows.md`, `test-plan.md`, `build-plan.md`.
- Decisions: `docs/adr/`. Runbooks (deploy, backup and restore, incidents): `docs/runbooks/`.
- Each app has a `README.md`: what it is, prerequisites, setup, how to run and test, env var names, links to the docs.
- Superpowers specs and plans: `docs/superpowers/specs/` and `docs/superpowers/plans/`, one of each per issue, with the issue number in the file name. They're working documents, not project docs, and aren't listed in `docs/README.md`.
- Change notes: `docs/changes/{issue}-{slug}.md`, one per task, waiting for the next release.
- Client inputs: `docs/inputs/{YYYY-MM-DD}-{slug}.md`, the meeting notes and briefs the PRD is based on. No phone numbers, emails, or other personal data.

## Doc header and status
- Every project doc starts with: `> Status: Draft · Version 0.1 · Updated YYYY-MM-DD · Owner: {name}`.
- Statuses: Draft → Approved. A doc edited on its own, with its command, bumps its version (minor for additions, major for scope changes), updates the date, adds a change-log line, updates `docs/README.md`, and goes back to Draft until it's approved again.
- Task branches never bump versions or edit change logs; they leave a change note instead. Before each release, `/sync-docs release` applies all notes: one version bump per doc and one change-log line per task. Those docs stay Approved, because each task's PR review approved its changes.

## Keeping docs true
- `sync-docs` keeps the docs in step with each task automatically: from the plan's Docs impact once the plan is approved, then as a check before the PR (see `workflow.md`). Each task edits only its own sections, so parallel tasks don't overwrite each other.
- A PR that changes behavior includes the matching doc updates: scope → PRD, endpoint → `openapi.yaml` and `api-spec.md`, schema → `data-model.md`, screens → `ui-flows.md`, test scope → `test-plan.md`.
- Tasks never edit `docs/build-plan.md`. It changes only through the planning skills (`plan-project`, `build-plan`, `change-request`), on their own docs branches; anyone can run them, usually the lead. New work found during a task becomes an issue labeled `planning`, added at sprint planning. The new task keeps that issue's number, so `github-issues` doesn't create a duplicate.
- Client requests that come after planning go through `change-request`. They're saved as `client-request` issues when they come in, then processed on a docs branch: after approval they update the PRD, any technical decisions (tech design and ADRs), and the build plan, and each decision is logged in the Change requests table of `docs/README.md`.
- `docs/api/openapi.yaml` is the API contract. Once code exists, `backend/prisma/schema.prisma` is the schema's source of truth. When a doc and the code disagree, fix the doc or flag the code.

## ADRs
- Write one for: a new library or service, an architecture pattern, the auth approach, data storage choices, any deviation from team standards, anything expensive to reverse.
- File: `docs/adr/NNNN-kebab-title.md`, numbered in sequence with 4 digits.
- Sections: Title · Status (Proposed, Accepted, Superseded by NNNN) · Date · Context · Decision · Consequences · Alternatives considered.
- Never rewrite an accepted ADR's decision. Write a new ADR that supersedes it.

## Writing style
- Plain English, short sentences, present tense. Headings and tables for structure.
- Diagrams in Mermaid, which renders on GitHub: `flowchart`, `sequenceDiagram`, `erDiagram`.
- Reference IDs (US-01, AC-01.2, T-1.3) and paths instead of repeating content.
- No secrets, real personal data, or credentials in docs.
