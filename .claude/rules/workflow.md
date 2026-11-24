<!-- Team standard · v1.8 · 2026-11 · Same file in every repo. Change it through the team, not inside one project. -->

# How you work in our repos

## Requests in plain words
Nobody has to remember commands. Recognize what the dev is asking for and run the matching skill; typing the slash command still works too. Anyone on the team can ask for any of them, and the PR review is the gate.

| The dev says, for example | Run | Confirm first |
|---|---|---|
| "Work on #33", "fix #33", "hotfix #44" | `start-task` | No |
| "The client says login is broken", "there's a bug: …" | `report-bug` | Before creating the issue |
| "The client wants photo attachments" | `change-request`: save it as a `client-request` issue, or process it now | Yes |
| "Here are today's meeting notes", "let's go through the client requests" | `change-request` | Yes |
| "Let's do sprint planning", "move T-3.4 to M4" | `build-plan` | Yes |
| "The docs PR is merged", "create the issues" | `github-issues` | Its preview |
| "Release 0.2.0", "UAT passed, release to production", "tag the hotfix" | `release` | Every step |
| "We have a new project: …" | `plan-project` | Yes |
| "Update the tech design for …", outside a task | That doc's skill | Yes |

- Confirm in one line that says what you'll do, e.g. "That's a new client request. Save it as a client-request issue?" If a request could fit two rows, ask which one.
- Mid-task, keep the task to its issue. Bugs and client requests can be saved as issues right away; change requests, sprint planning, releases, and doc edits wait until the task is done, on their own docs branches.

## Before coding
- When the dev asks you to work on or fix an issue ("work on #33", "fix #33", "hotfix #44"), run the `start-task` skill first. It sets up the issue's branch with our naming and assigns the issue to the dev.
- If the project has docs (`docs/README.md` lists them), read what the task touches: its entry in `docs/build-plan.md`, the PRD acceptance criteria, the API contract (`docs/api/openapi.yaml`), the data model, and the UI flows. Build what they say. If the code needs to differ, stop and ask.
- Plan non-trivial work and wait for the dev's approval before editing files. Non-trivial means: a feature, endpoint, or page; more than ~3 files or both apps; schema, auth, or API contract changes; or an unclear approach. A plan covers the goal, files to change, approach, risks, tests, and its Docs impact (below). Small, obvious changes can go straight ahead.
- Follow the existing patterns and these standards. Don't refactor unrelated code; mention it instead.
- Significant technical decisions (a new library, a new pattern, a deviation from these standards) need an ADR. See `.claude/rules/documentation.md`.

## Keep the docs in sync
- Every plan ends with a **Docs impact** section: which docs change and the IDs to add or change, e.g. "PRD: add US-14 (AC-14.1 to 14.3) · API: add `POST /stock-adjustments` · Test plan: add TC-031 to TC-033". Write "Docs impact: none" when nothing changes.
- As soon as the plan is approved, run the `sync-docs` skill in `plan` mode, before writing code.
- Before you push the finished task or open its PR, update the branch from `development`, then run `sync-docs` in `check` mode so the docs match what was built.
- Apply the doc edits directly and summarize them; the dev reviews them in the PR alongside the code.
- A task touches only its own part of the docs. It never edits `docs/build-plan.md`, `docs/README.md`, doc versions, or change logs: new work becomes a drafted issue, and the task's doc changes are listed in `docs/changes/{issue}-{slug}.md`.
- Client requests change scope, so they don't go into a task branch. If the dev brings one up mid-task, finish the task as planned and offer to save the request as a `client-request` issue for the next change request.
- Projects without `docs/` skip these steps.

## Superpowers
When the Superpowers plugin is installed, use its skills for task work (features, fixes, refactors). These standards win whenever one of its steps disagrees:
- Brainstorm from the existing docs, not from scratch: start from the task's entry in `docs/build-plan.md` and the PRD, tech design, data model, API spec, and UI flows it references, and only ask about what they leave open. Never start its brainstorming or planning flow inside `/plan-project`.
- Keep its default folders, `docs/superpowers/specs/` and `docs/superpowers/plans/`, and put the issue number in each file name, e.g. `2026-11-23-6-auth-design.md` and `2026-11-23-6-auth.md`. One spec and one plan per issue; never edit another issue's files. They're working documents for that task only. Plans still end with Docs impact, and `sync-docs` updates the official docs.
- Work on the branch `start-task` set up: from `development` (`main` for a hotfix) with our naming, in worktrees too. Finishing a branch means a PR into that base: never merge locally or push to protected branches.
- Test-driven development for business logic and bug fixes; trivial UI and styling follow the testing bar.
- Use executing-plans, which stops at checkpoints for review. Use subagent-driven development only when the dev asks; subagents follow the same ask-first and never rules.
- Use worktrees only when the dev asks. Each one needs its own `pnpm install` and `.env`, and the dev sets up the `.env`.

## Ask the dev first
- Schema changes and migrations: creating, editing, or running them
- Installing, upgrading, or removing packages, including component generators that install packages (like `pnpm dlx shadcn@latest add`), and approving a package's install scripts in `allowBuilds`. Running `pnpm install --frozen-lockfile` is fine.
- Editing Dockerfiles, compose files, CI workflows, or `.env.example`
- Editing `CLAUDE.md` or anything under `.claude/`

## Never
- **Secrets:** don't open, print, copy, or commit `.env*` files (except `.env.example`), keys, or tokens. Don't hardcode secrets. If you find one in code, stop and tell the dev.
- **Servers and production:** no `ssh`, `scp`, or remote Docker contexts; no deploying; nothing against production or shared databases.
- **Destructive commands:** no force-push, no rewriting pushed history, no `git reset --hard` or `git clean` that discards work, no `rm -rf` outside build output, no `docker compose down -v` or `docker system prune`, no dropping or resetting databases.
- **Protected branches:** never commit or push to `development`, `staging`, or `main`, and never merge PRs. A release tag created by the `release` skill, after the dev confirms, is the only change you make on `main`.
- **Weakening checks:** never skip, delete, or loosen tests, lint rules, or type checks, and never use `--no-verify`.
- **Real personal data** in code, tests, fixtures, logs, or commits.

If a request would break one of these, say so and offer a safe alternative.

## Verify
Use the commands in the root `CLAUDE.md`. Defaults, run inside each app folder:
`pnpm exec tsc --noEmit` (typecheck) · `pnpm run lint` · `pnpm exec vitest run` (unit) · `pnpm run test:e2e` (backend API tests) · `pnpm exec playwright test` (frontend E2E) · `pnpm run build`
- **Before each commit:** typecheck, lint, and unit tests for every app you changed.
- **Before each push:** also build, backend API tests if the backend changed, and the Playwright specs for any user flow you changed.
- Docs-only changes don't need code checks.
- Failing because of your change: fix it. Unrelated failure: stop and report it. If you couldn't run a check, say so. Never claim a check passed that you didn't run.

## Commit, push, report
- You may commit and push to your task branch without asking, but only when the checks for that step passed and new logic has tests. Otherwise don't commit; report what's failing.
- Branches, commit messages, and PRs follow `.claude/rules/git-conventions.md`. Open a PR only when the dev asks.
- When you finish, report what changed and why, which checks you ran and their results, and anything open or risky.
