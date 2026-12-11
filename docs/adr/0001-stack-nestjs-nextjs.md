# 0001. Stack: NestJS backend and Next.js frontend

- **Status:** Accepted
- **Date:** 2026-11-24

## Context
Ignition replaces a PHP/CodeIgniter app that has become hard to maintain. The team's core rules already fix TypeScript, pnpm, PostgreSQL with Prisma, REST, Zod, CASL, Tailwind, Vitest, Playwright, and Docker Compose. The backend and frontend frameworks are chosen per project. The PRD needs server-side business rules (job order lifecycle, stock ledger, compliance), file uploads, Excel and PDF output, a scheduled email job, desktop office pages, and phone-first driver pages.

## Decision
- **Backend:** NestJS 12 (ESM) with the kit's `nestjs` pack (Ready): global auth and CASL guards, `StandardSchemaValidationPipe` with Zod, `nestjs-cls`, `nestjs-pino`, `@nestjs/schedule`, `@nestjs/throttler`, `@nestjs/terminus`, `@nestjs/swagger`, Multer uploads.
- **Frontend:** Next.js App Router with the kit's `nextjs` pack (Ready): shadcn/ui on Tailwind, TanStack Query, React Hook Form with Zod, Zustand only for global client state, `@casl/react`, `lucide-react`, shadcn/ui charts.
- Project libraries are listed in `docs/tech-design.md` §3.

## Consequences
- Both packs are ready, so there are no drafts to write, and the team's conventions apply on day one.
- Two apps and two containers to build and deploy.
- Next.js server rendering adds a server-side hop to the API. Server code calls the API by its internal URL and forwards the session cookie.

## Alternatives considered
- **NestJS + React SPA (Vite):** a simpler frontend, but needs a drafted pack and loses server-side route protection.
- **Fastify or Hono + Next.js:** a lighter backend, but needs a drafted pack and more hand-built structure (guards, validation, jobs).
