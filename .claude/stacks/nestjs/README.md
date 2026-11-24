# Stack pack: NestJS

- **Status:** Ready · v1.1 · 2026-11
- **For:** `backend/`
- **Covers:** NestJS 12 (ESM) on the core backend rules: guards and decorators for login and CASL permissions, Zod validation through `StandardSchemaValidationPipe`, a response interceptor and exception filter, request context with `nestjs-cls`, and the official `@nestjs/*` packages.
- **Main packages:** `@nestjs/*` 12, `nestjs-cls`, `nestjs-pino`, `zod`, `zod-openapi`, `@casl/ability`, `@casl/prisma`, Prisma 7.

## Switch it on
`/plan-project` does this when the tech design picks NestJS: it copies `nestjs.md` into `.claude/rules/` and adds the commands below to `CLAUDE.md`. To do it by hand, do the same two things.

## Commands for CLAUDE.md (run in `backend/`)
- Dev server: `pnpm run start:dev`
- Unit tests: `pnpm exec vitest run` · API tests: `pnpm run test:e2e`
- Lint: `pnpm run lint` · Typecheck: `pnpm exec tsc --noEmit` · Build: `pnpm run build`
