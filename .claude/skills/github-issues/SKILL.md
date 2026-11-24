---
name: github-issues
description: "Bring GitHub up to date with docs/build-plan.md after a planning, sprint planning, or change request PR has merged: milestones, labels, and issues for new tasks, planning issues linked instead of duplicated, and decided client-request issues closed with their decision. Shows a preview and waits for approval, then writes new issue numbers back into the plan. Use when the dev says the docs PR is merged or asks to create the issues, e.g. \"the change request PR is merged\" or \"create the issues\". Also runs as /github-issues."
argument-hint: "[milestone, e.g. M1, or all]"
allowed-tools:
  - "Bash(gh auth status)"
  - "Bash(gh repo view *)"
  - "Bash(gh label list *)"
  - "Bash(gh issue list *)"
  - "Bash(gh pr view *)"
  - "Bash(git branch --show-current)"
  - "Bash(git fetch *)"
  - "Bash(git show *)"
  - "Bash(git status *)"
  - "Bash(git branch --list *)"
  - "Bash(git branch -r --list *)"
---

# GitHub issues from the build plan

Scope: $ARGUMENTS (all milestones if empty)

## 1. Preflight
- Run `gh auth status` and `gh repo view --json nameWithOwner,defaultBranchRef`. If gh isn't logged in or the repo has no GitHub remote, stop and explain how to fix it.
- Issues are made only from the plan in `development`, so nobody starts a task whose docs haven't merged. If you're on a docs branch (`git branch --show-current`) and its PR hasn't merged (`gh pr view --json state` doesn't say `MERGED`, or there's no PR), stop and ask the dev to merge it first.
- Read the plan from the latest `development`: `git fetch --prune origin`, then `git show origin/development:docs/build-plan.md`. It should be Approved; if not, say so and ask whether to continue.
- If the default branch isn't `development`, mention it: `Closes #N` only closes issues when a PR merges into the default branch.

## 2. Find what already exists
- Labels: `gh label list --limit 200`.
- Milestones: `gh api "repos/{owner}/{repo}/milestones?state=all&per_page=100"`.
- Issues: `gh issue list --state all --limit 1000 --json number,title,body,labels`.
- A task already has an issue when its Issue column in the plan has a number, an issue's title starts with `[T-x.y]`, or an issue's body contains `Task: T-x.y`. Those tasks are never duplicated.
- A task whose Issue column points to an issue still labeled `planning` was made from that issue. It gets linked in step 4, not created.
- Client requests: open issues labeled `client-request`. The Change requests table in `docs/README.md`, read from `origin/development`, shows which ones a merged change request decided: their issue number is in the Request column.

## 3. Preview and approval
Show what would be created or linked, with no changes yet:
- Labels missing from this set: `type: feature`, `type: chore`, `type: docs`, `type: bug`, `area: backend`, `area: frontend`, `area: infra`, `area: docs`, `planning`, `client-request`.
- Milestones: `M{n}: {name}`, with due dates from the plan.
- Issues to create: task ID, title, labels, milestone, dependencies.
- Planning issues to link: issue number, the task it becomes, and its new title, labels, and milestone.
- Client requests to update: issue number, the decision, and the comment it gets. Decided ones are closed; ones waiting on the client stay open.

Create nothing until the dev approves.

## 4. Create and link
In this order, after approval:
1. Missing labels: `gh label create "area: backend" --description "Backend API"`. The `planning` label's description: "New work for the next sprint planning"; `client-request`: "Client request for the next change request".
2. Missing milestones: `gh api "repos/{owner}/{repo}/milestones" -f title="M1: {name}" -f description="{goal}"`, adding `-f due_on="YYYY-MM-DDT00:00:00Z"` when the plan has a date.
3. Planning issues to link, so new issues can depend on them:
   `gh issue edit {number} --title "[T-3.5] {task title}" --milestone "M3: {name}" --add-label "type: feature" --add-label "area: frontend" --remove-label "planning"`, then
   `gh issue comment {number} --body "Planned as T-3.5 (M3) in docs/build-plan.md."`
4. New issues in dependency order, so dependencies can link to real issue numbers:
   `gh issue create --title "[T-1.2] {task title}" --body-file {file} --label "type: feature" --label "area: backend" --milestone "M1: {name}"`
5. Decided client requests, once the new issues exist, with `gh issue comment {number} --body "{comment}"`:
   - Accepted: "Accepted as {IDs}; tasks {T-x.y} ({issue numbers})." Then `gh issue close {number}`.
   - Already covered: "Already covered by {IDs} ({issue})." Then `gh issue close {number}`.
   - Later or Declined: "Recorded in the PRD's Later list." or "Declined; recorded under Out of scope." Then `gh issue close {number} --reason "not planned"`.
   - Ask the client: "Waiting on the client: {question}." Leave it open; the next change request picks it up again.

Write each new issue's body to a temporary file outside the repo (`mktemp`), using this format:

```markdown
Task: T-1.2 · Milestone: M1

## What
{description from the plan}

## Acceptance criteria
- [ ] {criterion}

## References
- Stories: US-03 (docs/prd.md)
- Endpoints: GET /orders (docs/api/api-spec.md)
- Pages: /orders (docs/ui-flows.md)
- Tests: TC-007 (docs/test-plan.md)

## Depends on
- #12 (T-1.1)

## Definition of done
- [ ] Typecheck, lint, tests, and build pass
- [ ] New logic has tests; affected Playwright specs pass
- [ ] Docs updated if behavior or contracts changed
- [ ] PR reviewed and merged into `development`
```

## 5. Write back and report
- If new issues were created, write their numbers into the plan on a `docs/issue-numbers-{YYYY-MM-DD}` branch, set up as described in `git-conventions.md` (Docs branches): fill the Issue column with `#number` for each new issue and change nothing else. Commit `docs: add issue numbers to the build plan` and offer to push it. Linked planning issues need no write-back; their numbers are already in the plan.
- Report what was created, linked, and skipped, with links, plus any failures.
- Never delete issues, labels, or milestones. Never close or edit an existing issue, except to link a `planning` issue and to update decided `client-request` issues, as in step 4.
