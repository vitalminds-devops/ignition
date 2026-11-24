# {Project name}

{Two or three sentences from the PRD overview: what the app does and for whom.}

Team standards are in `.claude/rules/`: the core rules plus this project's stack packs. Project docs are in `docs/` (index: `docs/README.md`). Before working on a task, read its entry in `docs/build-plan.md` and the docs it references.

## Stack
- Backend: {framework} with Prisma and PostgreSQL. Pack: `.claude/rules/{pack}.md` ({Ready, or Draft until it's added to the kit}).
- Frontend: {framework} with Tailwind and {component library}. Pack: `.claude/rules/{pack}.md` ({Ready or Draft}).

## Repo map
- `backend/`: the API. Base path `/api/v1`.
- `frontend/`: the web app.
- `docs/`: PRD, tech design, data model, API spec, UI flows, test plan, build plan, ADRs, runbooks.
- {other top-level folders, if any}

## Where to look
| Need | Read |
|---|---|
| Requirements and acceptance criteria | `docs/prd.md` |
| Architecture, auth, integrations | `docs/tech-design.md`, `docs/adr/` |
| Database schema | `backend/prisma/schema.prisma` (design: `docs/data-model.md`) |
| API contract | `docs/api/openapi.yaml` (readable: `docs/api/api-spec.md`) |
| Pages, forms, flows | `docs/ui-flows.md` |
| What to test | `docs/test-plan.md` |
| Tasks and their order | `docs/build-plan.md` |
| Client requests and decisions | `docs/README.md` (Change requests), `docs/inputs/` |

## Commands
- Install: `pnpm install` inside each app folder (pnpm only, never npm or yarn).
- Backend (`cd backend`): {commands from the backend pack's README}
- Frontend (`cd frontend`): {commands from the frontend pack's README}
- {Keep these in sync with the package.json scripts once the apps exist.}

## Project specifics
- **Auth:** {approach from the tech design, with its ADR}
- **Permissions:** CASL rules from {code in `src/authz/role-permissions.ts`, or the database}. Roles: {role: what it can do}
- **Integrations:** {system: purpose, where its client lives}
- **Environments:** `development` → {dev URL} · `staging` → {staging URL} · `main` → {production URL}
- **Env vars (names only):** {list}

## Domain glossary
- **{Term}:** {meaning}

## Known gotchas
- None yet. Add one line whenever Claude repeats a mistake.
