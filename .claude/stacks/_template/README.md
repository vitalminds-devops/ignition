# Writing a stack pack

A stack pack shows how one framework meets the core rules in `.claude/rules/`. The kit ships ready packs in `.claude/stacks/`. When a project picks a framework without a pack, `/plan-project` drafts one by following this page.

Every project is TypeScript, so a pack only covers the framework. TypeScript, pnpm, Zod, PostgreSQL with Prisma, REST, CASL, Tailwind, Vitest, and Playwright are already decided by the core rules.

## What a pack contains
- `README.md`: status, the folder it's for, what it covers, the main packages, how to switch it on, and the commands for `CLAUDE.md`.
- One rule file named after the framework (`express.md`, `vue.md`), scoped with `paths` to `backend/**` or `frontend/**`. Start from [backend-pack.md](backend-pack.md) or [frontend-pack.md](frontend-pack.md).

## Drafting a pack in a project
1. Read the core rules the pack must meet: `backend.md` or `frontend.md`, plus `authorization.md`, `api-design.md`, `testing.md`, `logging-monitoring.md`, `security.md`, and `docker-deployment.md`.
2. Use the library picks recorded in the tech design's stack ADR. For any slot still open, prefer the framework's own features and official packages and the approved libraries in `libraries.md`, check the current stable versions in the official docs, and name every library the pack picks.
3. Fill in every row of the template's "Core concerns" table. Don't repeat the core rules; say how this framework does them.
4. Use the header `<!-- Stack pack: {Framework} · v0.1 · {YYYY-MM} · Draft -->`.
5. Save the rule file as `.claude/rules/{framework}.md` in the project, put its commands in `CLAUDE.md`, and record the framework choice in the tech design's stack ADR.
6. The draft is reviewed in the planning PR, like the docs.

## Promoting a draft to the kit
Once a drafted pack has carried a project through its first milestone, the lead copies it into the kit as `.claude/stacks/{framework}/`, adds its README, sets the status to Ready and the version to 1.0, and shares it like any other kit change.
