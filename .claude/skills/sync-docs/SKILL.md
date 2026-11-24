---
name: sync-docs
description: "Update the project docs for one task without touching other tasks' work. Applies the task's Docs impact to the PRD, tech design, data model, API spec and openapi.yaml, UI flows, and test plan, and records a change note. Run it automatically after a task plan is approved (plan mode) and before its PR (check mode); release mode applies all change notes before a release (the release skill runs it; /sync-docs release {version} also works)."
argument-hint: "[plan | check | release] [plan file or version]"
---

# Sync docs

Arguments: $ARGUMENTS

- **plan** mode: right after a task plan is approved, before coding.
- **check** mode: before the PR, once the branch is updated from `development`.
- **release** mode: before promoting `development` to `staging`, run by whoever prepares the release.
- No mode given: `plan` if nothing is implemented on this branch yet, otherwise `check`.

If the repo has no `docs/README.md`, say the project has no docs from `/plan-project` yet and stop.

## Keep tasks independent
Several devs run this on their own branches at the same time. One task must never overwrite another's work:
- **Edit only what this task changes**, in place: the specific stories, criteria, endpoints, fields, pages, or test cases. Never rewrite, reorder, or reformat other sections.
- **Never edit `docs/build-plan.md` from a task.** If the task uncovers new work, draft a GitHub issue labeled `planning`, saying which issue it came from, and create it once the dev confirms (`gh issue create --label planning`). It's added to the build plan at sprint planning, and the new task keeps that issue's number.
- **No version bumps, date changes, or change-log lines on task branches**, and no edits to `docs/README.md`. Record the task's doc changes in its change note (step 4); release mode applies them once.
- **New IDs** take the next free number on this branch (US-23, AC-13.6, TC-059). In check mode, renumber any new ID of this task that another merged task already used, together with its references in this branch. Never renumber IDs this task didn't create.
- If another merged task or an approved change request changed the same requirement, stop and ask the dev. That's a real decision, not a merge detail.

## 1. Gather inputs
- **The plan:** the file named in the arguments, or the plan approved in this session (plan mode or the issue's Superpowers plan in `docs/superpowers/plans/`). If it's unclear which plan, ask.
- **Its Docs impact section.** If it's missing, work out the impact with the table below and tell the dev.
- **Check mode:** the branch's changes against `development` (`git diff development...HEAD`, or `origin/development`). The branch must already include the latest `development`; if it doesn't, ask the dev to update it first.
- Each doc you'll edit, its template in `.claude/skills/{doc}/` (`prd`, `tech-design`, `data-model`, `api-spec`, `ui-flows`, `test-plan`), and `.claude/rules/documentation.md`, plus `api-design.md` for API changes and `database-prisma.md` for schema changes.

## 2. Decide what changes
| When the plan or the code… | Update |
|---|---|
| adds or changes behavior, business rules, or scope | `docs/prd.md`: stories (US), acceptance criteria (AC), business rules (BR) |
| adds a module, integration, job, or significant decision | `docs/tech-design.md`, plus an ADR for the decision |
| adds or changes entities, fields, relations, or indexes | `docs/data-model.md` |
| adds or changes endpoints, fields, or error codes | `docs/api/openapi.yaml` and `docs/api/api-spec.md` |
| adds or changes pages, forms, or flows | `docs/ui-flows.md` |
| adds acceptance criteria, endpoints, or roles | `docs/test-plan.md` |
| needs work outside this task | a drafted GitHub issue, never `docs/build-plan.md` |

## 3. Edit
- Keep each doc's template structure. IDs are never reused; removed items stay listed, marked "Removed (#{issue})".
- New acceptance criteria get test cases; new endpoints reference their stories.
- `openapi.yaml` stays valid OpenAPI 3.1 and agrees with `api-spec.md`. In check mode the code shows what exists: `schema.prisma` for the data model, controllers and their Zod schemas for the API.
- If the plan contradicts an approved requirement, stop and ask before changing it. In check mode, if the code contradicts an approved doc in a way the plan didn't intend, report it instead of rewriting the doc to match.

## 4. Write the change note
Create or update `docs/changes/{issue}-{short-slug}.md`. There's one file per task, so tasks never edit the same note:

```markdown
# #31 Accept up to 5% over-delivery

- PRD: changed AC-13.2; added BR-10
- API spec: `POST /purchase-orders/{purchaseOrderId}/receipts` accepts the tolerance; `OVER_RECEIPT` message updated
- Tech design: added env var `OVER_RECEIPT_TOLERANCE_PERCENT`
- Test plan: updated TC-027; added TC-059
```

## 5. Commit and summarize
- Commit on the task branch, e.g. `docs: sync docs for #31`. Docs-only commits don't need code checks.
- Summarize in a few lines: the docs changed, IDs added or changed, anything renumbered, and anything that needs a decision.

## Release mode
Run on a `docs/release-{version}` branch, set up first as described in `git-conventions.md` (Docs branches), before the `development` → `staging` promotion:
1. Read every note in `docs/changes/`.
2. For each doc the notes touch, bump the version once (minor for additions, major for scope changes), set the date, and add one change-log line per task, e.g. `1.1 · 2027-02-12 · Accept over-delivery (#31); new issue purpose (#32)`.
3. Update the versions and dates in `docs/README.md`.
4. Delete the processed notes, commit `docs: update doc versions for {version}`, and offer to push it and open the PR into `development`. The `release` skill takes it from there.
