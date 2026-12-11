# Contributing

How we build this project. Claude Code follows the full standards in `.claude/rules/` automatically; this page is the short version for people.

## Setup
- Install Claude Code and always start it from the repo root, so every rule loads.
- Install Node.js 24 and pnpm. The root `package.json` pins pnpm for both apps. From the root, run `pnpm install --frozen-lockfile` and follow the [backend setup](backend/README.md) for the shared local `.env`.
- Run `pnpm dev` to start both apps. `pnpm check` runs typecheck, lint, and unit tests. `pnpm build` builds both apps. Pass `--filter=ignition-frontend` or `--filter=ignition-backend` to run one app's tasks.
- Turborepo reuses successful checks and build outputs when the inputs match. GitHub Actions persists that cache across runs. For a fresh local build, run `pnpm build --force`.
- The Superpowers plugin is enabled for this repo in `.claude/settings.json`. If Claude Code says it isn't installed, run this once: `claude plugin install superpowers@claude-plugins-official --scope project`.

## Just say it
You don't need to remember commands. Tell Claude what you need in plain words, and it runs the right step. It asks before anything that creates issues, changes the docs, or starts a release. Typing the command still works.

| You say, for example | Claude |
|---|---|
| "Work on #31", "Fix #57", "Hotfix #60" | Creates the branch and starts the task |
| "The client says login is broken", "there's a bug: …" | Checks it's a bug, drafts the issue, and offers to start the fix (`/report-bug`) |
| "The client wants photo attachments" | Saves it as a `client-request` issue, or starts a change request now (`/change-request`) |
| "Here are today's meeting notes" | Runs a change request with the notes and the saved requests (`/change-request`) |
| "Let's do sprint planning" | Adds the planning issues to the build plan (`/build-plan`) |
| "The docs PR is merged" | Creates and links the issues (`/github-issues`) |
| "Release 0.2.0" | Walks through the release, one step at a time (`/release`) |
| "We have a new project: …" | Plans the project (`/plan-project`) |

Anyone can ask for any of these. Planning, client requests, and releases are usually the lead's, and every change still goes through a PR.

## Project docs
Product and technical docs live in `docs/` (index: `docs/README.md`). They were created with `/plan-project`.

**The docs update themselves as you work.** Every task plan ends with a "Docs impact" section. When you approve the plan, Claude runs `/sync-docs` to update the affected docs, and runs it again before the PR to match what was actually built. The doc changes ship in the same PR as the code, so you review them together.

To change one doc on purpose, outside a task, ask in plain words ("update the tech design for …") or use its command:

| Doc | Command |
|---|---|
| Requirements: `docs/prd.md` | `/prd` |
| Architecture and decisions: `docs/tech-design.md`, `docs/adr/` | `/tech-design` |
| Data model: `docs/data-model.md` | `/data-model` |
| API contract: `docs/api/openapi.yaml`, `docs/api/api-spec.md` | `/api-spec` |
| Pages and flows: `docs/ui-flows.md` | `/ui-flows` |
| Test plan: `docs/test-plan.md` | `/test-plan` |
| Tasks: `docs/build-plan.md` | `/build-plan` at sprint planning, then `/github-issues` |
| Client requests after planning | `/change-request`, then `/github-issues` |

Each of these commands works on its own `docs/` branch, which Claude creates from the latest `development` (see Docs branches in `.claude/rules/git-conventions.md`), and its changes reach `development` through a PR. Issues are created only after that PR merges: say "the PR is merged" and Claude does it.

## Working on a task

### New feature
1. Say "Work on #31". Claude creates the branch from the latest `development` (`feat/31-{description}`), assigns the issue to you, and starts.
2. **Brainstorm** (Superpowers): Claude reads the task's entry in the build plan and the docs it references, asks only about what they leave open, and saves a spec in `docs/superpowers/specs/`.
3. **Plan** (Superpowers writing-plans): small steps with files and tests, ending with Docs impact, saved in `docs/superpowers/plans/`. You approve it.
4. **Docs sync** (automatic): Claude updates the affected docs from the plan, e.g. new stories in the PRD and new endpoints in the API spec.
5. **Build** (Superpowers executing-plans with test-driven development): Claude works in batches and stops at checkpoints for your review.
6. **Verify and review** (verification-before-completion, requesting-code-review): the checks pass and the work is reviewed against the plan.
7. **Docs check** (automatic): after you update the branch from `development`, Claude makes the docs match what was actually built.
8. Open the PR into `development`.

### Bug fix
1. Describe the bug, or say "Fix #57" if it already has an issue. Without an issue, Claude checks the report against the docs, drafts the issue, and creates it once you confirm. Then it creates `fix/57-{description}` from the latest `development`.
2. **Debug** (Superpowers systematic-debugging): Claude finds the root cause before changing code.
3. Write a failing test that reproduces the bug, then fix it.
4. **Verify** (verification-before-completion), then the docs check if behavior or a contract changed, then open the PR.

### Every task
- Approve migrations, new packages, and Docker, CI, or env changes only when you understand them.
- Checks before each commit: typecheck, lint, unit tests. Before each push: also build, backend API tests, and the Playwright specs for flows you changed. Claude runs these too.
- PR: a Conventional Commit title, `Closes #{issue}`, how you tested it, and deploy notes.
- For UI changes, attach screenshots directly to the PR description. Commit images only when they serve as a lasting design reference. [PR conventions](.claude/rules/git-conventions.md#pull-requests)
- Read your whole diff before asking for review. You own every line, whoever typed it.
- A teammate approves, the PR is squash-merged, and the branch is deleted.

## Working in parallel
Two devs can run Superpowers on different features at the same time without touching each other's work:
- **Own branch, own spec and plan.** Each feature has its own issue and branch, and its own Superpowers spec and plan, named with the issue number (e.g. `docs/superpowers/plans/2026-11-23-6-auth.md`). Nobody edits another feature's files.
- **The build plan doesn't change during tasks.** New work found mid-task becomes an issue labeled `planning` (Claude drafts it and creates it once you confirm); sprint planning adds it to `docs/build-plan.md`, keeping the same issue.
- **Small doc edits only.** `sync-docs` changes just the sections your feature affects. Doc versions and change logs aren't touched on task branches; your doc changes are listed in `docs/changes/{issue}-{slug}.md` and applied at release.
- **Update before merging.** Branch protection makes you merge the latest `development` before your PR can merge. `sync-docs` then renumbers your new IDs if another feature already merged the same numbers.
- **Real overlaps need a conversation.** If both features change the same requirement or the same code, git shows a conflict. Settle it with the other dev instead of picking a side.
- **Two features on one machine:** use one worktree per branch.

## Client requests
- **While planning:** give `/plan-project` the client's notes or feature list, pasted or as a file in `docs/inputs/`. Claude builds the docs from them and asks only about what they leave open.
- **When the client asks for something:** tell Claude what they asked. Claude saves it as a `client-request` issue, or runs a change request right away if you want.
- **A change request** (usually the lead, after a client meeting) takes the meeting notes plus every saved request. Claude creates a `docs/change-request-{date}` branch and sorts each request into already covered, new, changes something approved, unclear, or a bug. You decide what's accepted; Claude updates the PRD, makes any technical decisions with you (tech design and ADRs), adds the tasks to the build plan, and logs each decision in `docs/README.md`. Once the PR merges, say so: Claude creates the new issues and closes the decided requests.
- **Changes to approved requirements** need sign-off from the PRD's approver, usually the client, before they're planned.
- **During a task,** don't build a new client request in your branch. Tell Claude, and it saves the request as an issue for the next change request.

## Superpowers house rules
Our standards win whenever a Superpowers step disagrees:
- The PRD, API spec, and data model are the source of truth. Superpowers' specs and plans are working documents in `docs/superpowers/`, one of each per issue.
- Branches start from `development` with our naming, in worktrees too. Finishing a branch always means a PR into `development`, never a local merge.
- Test-driven development for business logic and bug fixes; trivial UI and styling can skip it.
- Start with executing-plans, which stops at checkpoints. Use subagent-driven development only when you ask for it.
- Worktrees are optional. Each one needs its own `pnpm install` (quick, thanks to pnpm's shared store) and `.env`, and you set up the `.env` yourself.
- `/plan-project` doesn't use Superpowers. It's the project-level planning step; Superpowers is for the tasks that follow.

## Branches and environments
| Branch | Purpose | Deploys to |
|---|---|---|
| `development` | Integration; the default branch | Dev server |
| `staging` | Release candidate for UAT | Staging server |
| `main` | Production | Production |

- All three are protected: changes arrive only through PRs with 1 approval and passing CI. `development` also requires your branch to be up to date.
- Task branches come from an up-to-date `development`: `{type}/{issue}-{short-description}`, e.g. `feat/24-receive-purchase-order`. Claude creates them when you say "work on #24", taking the type from the issue's label.
- Hotfixes: say "Hotfix #60" (or describe the problem and choose hotfix), and Claude creates `hotfix/60-{description}` from `main`. After the PR into `main` merges, say "tag the hotfix": Claude creates the tag and opens the PRs that merge `main` back into `staging` and `development`.

## Commit messages
Conventional Commits: `type(scope): summary`
- Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `build`, `ci`, `revert`
- Scopes: `backend`, `frontend`, `infra`, `docs`, or a module name
- Examples: `feat(backend): receive items against a purchase order` · `fix(frontend): show an error when stock is insufficient`
- Imperative, lowercase, no trailing period, 72 characters max. Breaking changes: `feat(backend)!: …` plus a `BREAKING CHANGE:` footer.

## Pull requests
- One task per PR, ideally under ~400 changed lines.
- Behavior changes include the matching doc updates (Claude's docs check handles this).
- Reviewers check that the PR:
  - does what the issue asks, including edge cases
  - protects new endpoints and doesn't expose sensitive fields
  - has migrations that are safe on existing data
  - has tests that would fail if the logic broke
  - updates the docs where behavior or contracts changed, without touching the build plan
  - contains no unrelated changes or unapproved packages

## Releases
Say "release 0.2.0", or ask Claude what's next in the release. It works out the next step, confirms it, and runs it:
1. **Release docs** on `docs/release-{version}`: every task's change note applied, one version bump per doc, one change-log line per task. Merge its PR.
2. **A PR from `development` into `staging`.** Merge it with a merge commit, deploy staging, and the client tests.
3. **After sign-off, a PR from `staging` into `main`.** Merge it with a merge commit.
4. **The tag `vMAJOR.MINOR.PATCH` and a GitHub Release** with generated notes, once you confirm.

People merge every PR and deploy. `feat` bumps the minor version, `fix` the patch, and breaking changes the major.

## Clean code essentials
- **Names:** kebab-case files; camelCase variables and functions; PascalCase classes, types, and components; verbs for functions; `is`/`has` for booleans; domain terms from the PRD.
- **Small units:** one job per function (about 40 lines max), at most 3 parameters, early returns, no nested ternaries.
- **Strict types:** no `any`, no `@ts-ignore`, explicit return types on exported functions.
- **Errors:** never swallow them; validate input at the boundary; throw `Error` subclasses.
- **Clean up:** no magic numbers, dead or commented-out code, or leftover `console.log`.
- **Comments:** explain why, not what. TODOs reference an issue: `// TODO(#123): …`.
- **Data:** money is never a float; dates are stored and sent in UTC.
- **Reuse first:** look for existing helpers and components, and the approved libraries in `libraries.md`. New packages need approval, and an ADR if they're a significant choice.

## Testing
- New or changed business logic gets tests; bug fixes get a test that fails without the fix.
- Every endpoint gets API tests: success, validation, 401/403, not found, and business rules.
- Critical journeys get Playwright tests.
- Never skip, `.only`, or delete a failing test to get green.

## Security
- Never commit secrets or `.env` files. Never paste secrets, production data, or customer personal data into a prompt.
- Every endpoint requires authentication unless it's explicitly public, and declares its permission (an action plus a subject, like `update Product`). CASL checks it down to the record and the field.
- Personal data is handled per the Data Privacy Act of 2012 (RA 10173).

## Working with Claude Code
- It plans before non-trivial work and asks before migrations, packages, and Docker, CI, or env changes.
- It never touches secrets or servers, never pushes to `development`, `staging`, or `main`, and never merges or deploys. People do that. The one thing it creates on `main` is a release tag, after you confirm.
- It commits and pushes to task branches only after the checks pass.
- When it repeats a mistake, add one line under "Known gotchas" in `CLAUDE.md`, through a PR.

## Where the full standards live
| File in `.claude/rules/` | Covers |
|---|---|
| `workflow.md` | How Claude works: planning, docs sync, Superpowers, approvals, checks |
| `coding-standards.md` | Clean code, TypeScript, and pnpm |
| `libraries.md` | Approved libraries for common needs: dates, Excel, PDFs, email, and more |
| `git-conventions.md` | Branches, commits, PRs, releases |
| `security.md` | Secrets, auth, personal data |
| `backend.md`, `authorization.md`, `api-design.md`, `database-prisma.md`, `logging-monitoring.md` | Backend, any framework: layers, Zod validation, CASL permissions, Prisma, logging |
| `frontend.md` | Frontend, any framework: Tailwind, the API client, forms, page states, permissions in the UI |
| `testing.md` | Tests |
| `docker-deployment.md` | Docker and deployment |
| `documentation.md` | Docs, client inputs, Superpowers files, change notes, and decision records (ADRs) |

**Stack packs** in `.claude/stacks/` map these rules onto one framework each; NestJS and Next.js are ready. `/plan-project` copies the project's packs into `.claude/rules/`, or drafts a pack when its framework has none. Drafts are reviewed in the planning PR, and the lead adds proven ones to the kit.

Commands live in `.claude/skills/`, and the plugin setting in `.claude/settings.json`. These standards are shared by every team repo: changes are agreed as a team, the version line at the top of the changed file is bumped, and the file is copied to every repo.
