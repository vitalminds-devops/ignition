---
name: start-task
description: "Set up work on a GitHub issue: read it, create or switch to its branch from the latest development (main for a hotfix) with the team's naming, and assign the issue to the dev. Use first whenever the dev asks to work on, start, pick up, fix, or hotfix an issue, e.g. \"work on #33\", \"fix issue 33\", or \"hotfix #44\". Also runs as /start-task {issue}."
argument-hint: "[issue number, e.g. 33]"
allowed-tools:
  - "Bash(gh auth status)"
  - "Bash(gh issue view *)"
  - "Bash(git status *)"
  - "Bash(git fetch *)"
  - "Bash(git branch --list *)"
  - "Bash(git branch -r --list *)"
  - "Bash(git switch *)"
---

# Start a task

Issue: $ARGUMENTS (or the number the dev gave)

Set up the issue's branch before any brainstorming, planning, or code. Devs don't create task branches by hand.

## 1. Check the working tree
Run `git status --porcelain`. If there are uncommitted changes, stop and ask the dev what to do with them: commit them where they are, stash them, or start this task in a worktree. Never discard them.

## 2. Read the issue
- `gh issue view {number} --json number,title,state,labels,assignees`. If the dev gave a task ID (`T-1.2`), find its issue number in the Issue column of `docs/build-plan.md` first.
- If `gh` isn't logged in, take the title from the issue's task in `docs/build-plan.md`, or ask the dev.
- Stop and tell the dev if the issue is closed, labeled `planning` (it isn't in the build plan yet; it gets planned at sprint planning first), or labeled `client-request` (it gets decided in a change request first). Continue only if they say so.
- If it's assigned to someone else, ask before starting. They may already be on it.

## 3. Name the branch
Follow `.claude/rules/git-conventions.md`: `{type}/{issue}-{short-description}`.
- **Type** from the issue's label: `type: feature` → `feat`, `type: bug` → `fix`, `type: chore` → `chore`, `type: docs` → `docs`. With no type label, pick one from the title (`feat` by default) and say which. The dev's words win: "work on #41 as a refactor" → `refactor`.
- **Hotfix:** when the dev says hotfix, or that the fix is for production now, the type is `hotfix` and the base is `main`.
- **Description:** 2 to 5 key words from the title, lowercase kebab-case, without the task ID, at most 40 characters.

| Issue | Label or request | Branch |
|---|---|---|
| #8 "[T-1.2] Receive stock into a warehouse" | `type: feature` | `feat/8-receive-stock` |
| #33 "Stock on hand shows zero for Warehouse B" | `type: bug` | `fix/33-stock-on-hand-warehouse-b` |
| #41 "Split the stock service" | "work on #41 as a refactor" | `refactor/41-split-stock-service` |
| #44 "Double transfer when Submit is clicked twice" | "hotfix #44" | `hotfix/44-double-transfer`, from `main` |

## 4. Create or switch to the branch
1. `git fetch --prune origin`.
2. Look for a branch this issue already has: `git branch --list "*/{number}-*"` and `git branch -r --list "origin/*/{number}-*"`. If one exists, `git switch` to it instead of creating another. If you're already on it, there's nothing to do.
3. Otherwise, create the branch from the latest base without tracking the base, so a plain `git push` can never target it:
   `git switch --no-track -c {branch} origin/development` (`origin/main` for a hotfix).
4. Don't push yet. The first push, once the checks pass, sets the upstream: `git push -u origin {branch}`.

If the dev asked for a worktree, create one instead of switching: `git worktree add --no-track -b {branch} ../{repo-folder}-{number} origin/development`. Remind them it needs its own `pnpm install` and `.env`.

## 5. Claim, report, continue
- If the issue has no assignee, assign it to the dev so teammates see it's taken: `gh issue edit {number} --add-assignee @me`.
- Report in one line, e.g. "On `fix/33-stock-on-hand-warehouse-b`, new from `origin/development`. #33 is assigned to you."
- If the dev asked to work on or fix the issue, carry on: read what it touches and start brainstorming (`.claude/rules/workflow.md`). If they only ran `/start-task`, stop here.
