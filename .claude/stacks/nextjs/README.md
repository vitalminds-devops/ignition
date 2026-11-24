# Stack pack: Next.js

- **Status:** Ready · v1.1 · 2026-11
- **For:** `frontend/`
- **Covers:** Next.js App Router on the core frontend rules: Server Components, TanStack Query, React Hook Form with Zod, shadcn/ui on Tailwind, Zustand, and permission-aware UI with `@casl/react`.
- **Main packages:** `next`, `react`, `@tanstack/react-query`, `react-hook-form`, `@hookform/resolvers`, `zod`, `zustand`, `@casl/ability`, `@casl/react`, `lucide-react`, and shadcn/ui components (including charts, built on `recharts`).

## Switch it on
`/plan-project` does this when the tech design picks Next.js: it copies `nextjs.md` into `.claude/rules/` and adds the commands below to `CLAUDE.md`. To do it by hand, do the same two things.

## Commands for CLAUDE.md (run in `frontend/`)
- Dev server: `pnpm run dev`
- Unit tests: `pnpm exec vitest run` · End-to-end: `pnpm exec playwright test`
- Lint: `pnpm run lint` · Typecheck: `pnpm exec tsc --noEmit` · Build: `pnpm run build`
