<!-- Team standard · v1.7 · 2026-11 -->

# Git conventions

## Long-lived branches
| Branch | Purpose | Deploys to | Updated by |
|---|---|---|---|
| `development` | Integration of finished tasks. The GitHub default branch. | Dev server | PRs from task branches (squash merge) |
| `staging` | Release candidate for testing and UAT | Staging server | PR from `development` (merge commit) |
| `main` | Production | Production | PR from `staging` or a `hotfix/*` branch |

- All three are protected: no direct pushes, no force-push, no deletion. PRs need 1 approval and passing CI.
- `development` also requires branches to be up to date before merging, so every PR is tested with everything merged before it.
- `development` is the default branch, so PRs target it and `Closes #123` closes the issue on merge.

## Task branches
- Create from an up-to-date `development`: `{type}/{issue}-{short-kebab-description}`, e.g. `feat/42-order-export`, `fix/57-empty-cart-total`. `{type}` is one of the commit types below.
- `{type}` follows the issue's label: `type: feature` → `feat`, `type: bug` → `fix`, `type: chore` → `chore`, `type: docs` → `docs`.
- Claude creates the branch when the dev says "work on #42" (the `start-task` skill), from `origin/development` without tracking it, so a plain `git push` can't target `development`.
- One task (one issue) per branch. Keep it short-lived: days, not weeks.
- Docs work without an issue goes on a docs branch (next section).
- Stay current by merging `development` into your branch, or rebasing if nobody else works on it, and always right before opening the PR. Never rebase shared or protected branches.

## Docs branches
The planning and docs skills each work on their own branch, with no issue number. `{YYYY-MM-DD}` is the day the command runs.

| Command | Branch |
|---|---|
| `/plan-project` | `docs/plan-project` |
| `/build-plan` at sprint planning | `docs/sprint-planning-{YYYY-MM-DD}` |
| `/change-request` | `docs/change-request-{YYYY-MM-DD}` |
| `/github-issues`, writing issue numbers into the plan | `docs/issue-numbers-{YYYY-MM-DD}` |
| Release docs (`release`, or `/sync-docs release {version}`) | `docs/release-{version}` |
| A doc's own command: `/prd`, `/tech-design`, `/data-model`, `/api-spec`, `/ui-flows`, `/test-plan` | `docs/{command}-{YYYY-MM-DD}`, e.g. `docs/tech-design-2026-12-10` |

Claude sets up the branch before changing any file, the way `start-task` does for tasks:
1. If there are uncommitted changes, stop and ask the dev what to do with them. Never discard them.
2. Already on that branch: continue. On another docs branch: ask whether to add this work to it or start the new one. On a task branch (any branch with an issue number): say so, and ask before switching.
3. Otherwise run `git fetch --prune origin`, then `git switch --no-track -c {branch} origin/development`. If a branch with that name already exists, ask the dev.
4. Commit there and offer to push it (`git push -u origin {branch}`). It reaches `development` through a PR, like any other change.

- A command run inside another one stays on that command's branch: the doc commands inside `/plan-project`, and the PRD and build plan updates inside `/change-request`.
- `/plan-project` creates its branch when it commits, at the end.

## Hotfixes
- `hotfix/{issue}-{description}` from `main`, PR into `main`. When the dev says "hotfix #60", Claude creates it.
- Once it's tagged, the `release` skill opens PRs that merge `main` back into `staging` and `development`. People merge them with merge commits, so nothing is lost.

## Merging
- Task branch → `development`: **squash merge**. The PR title becomes the commit, so it must follow Conventional Commits.
- `development` → `staging` and `staging` → `main`: **merge commit**. Never squash or rebase promotions; it makes the branches diverge.
- Delete task branches after merging.

## Commit messages (Conventional Commits)
- Format: `type(scope): summary`, e.g. `feat(backend): add order export endpoint`.
- Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `build`, `ci`, `revert`.
- Scopes: `backend`, `frontend`, `infra`, `docs`, or a module name.
- Summary: imperative, lowercase, no trailing period, 72 characters max. Add a body when the why isn't obvious.
- Breaking change: `feat(backend)!: …` plus a `BREAKING CHANGE:` footer.
- Small, focused commits that each build. Don't mix refactors with behavior changes.
- Never commit secrets, `.env*` files (except `.env.example`), build output, `node_modules`, or large binaries.

## Pull requests
- Title in Conventional Commit format.
- Description: what and why, `Closes #{issue}`, how it was tested, and deploy notes (new env vars, migrations, manual steps).
- For UI changes, capture the changed interface with test data and attach screenshots directly to the PR description under **Screenshots**. Show desktop and mobile when the layout changes by screen size. Commit images only when they also serve as a lasting design reference.
- Drag images into the PR description in GitHub, or pass `--attach '<screenshot-path>#<short description>'` to `gh pr create` or `gh pr edit`. Check that the screenshots render in the PR. [GitHub CLI attachment guide](https://docs.github.com/en/github-cli/github-cli/attaching-files-with-github-cli)
- One task per PR, ideally under ~400 changed lines excluding generated files.
- The author reviews their own diff first; a teammate approves; CI passes.

## Releases
- Releases run through the `release` skill ("release 0.2.0"), one confirmed step at a time: the release docs on `docs/release-{version}`, which apply the tasks' change notes; a PR from `development` into `staging` for UAT; a PR from `staging` into `main` after sign-off; then the tag and GitHub Release. People merge every PR and deploy.
- Promote `development` → `staging` when a set of tasks is ready for UAT, and `staging` → `main` after sign-off.
- After the merge into `main`, the `release` skill creates the tag `vMAJOR.MINOR.PATCH` and a GitHub Release with generated notes (`gh release create`), once the dev confirms.
- Versioning (SemVer): `feat` → minor, `fix` or `perf` → patch, breaking change → major.
