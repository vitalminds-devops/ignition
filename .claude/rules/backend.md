---
paths:
  - "backend/**"
---

<!-- Team standard · v1.0 · 2026-11 -->

# Backend standards (any framework)

These apply to every backend, whatever framework the project picked. The project's backend pack in `.claude/rules/` (for example `nestjs.md`) shows how to do each of them in that framework. If the pack and this file disagree, this file wins; point out the conflict to the dev.

Fixed for every backend: TypeScript as ESM, PostgreSQL with Prisma (`database-prisma.md`), REST (`api-design.md`), Zod validation, CASL permissions (`authorization.md`), pino logging (`logging-monitoring.md`), and Vitest with Supertest (`testing.md`).

## Layers: route → service → Prisma
- **Route handler:** the route, its permission, its input schemas, and its status code. No business logic and no database calls.
- **Service:** business logic, record-level permission checks, and data access through the one Prisma client. Returns plain objects built with Prisma `select`, never whole models with sensitive fields.
- One module (folder) per business capability, named in the plural (`products`). A module's service owns its tables; other modules call that service instead of querying those tables.
- Shared code goes in `src/common/`. No catch-all "utils" files inside modules.

## ESM and imports
- Relative imports end in `.js`.
- Imports across folders use the `#src/` alias, set up once with Node subpath imports in `package.json`. tsconfig `paths` alone don't work at runtime.

## Validation with Zod
- Every body, query, and path parameter is checked against a Zod schema before the handler runs, by one central mechanism (a pipe, middleware, or the framework's schema option), never by hand inside handlers.
- Schemas live in `{module}.schemas.ts`, with types inferred from them (`z.infer`). No separate DTO classes.
- Bodies and queries use `z.strictObject()`, so unknown fields are rejected.
- Query and path values arrive as strings: use `z.coerce.number()` for numbers and `z.uuid()` for ids.
- List queries extend the shared `paginationQuerySchema`: `page` from 1, `pageSize` 20 by default and at most 100, and `sort` on allowlisted fields.
- Shared schemas live in `src/common/`: pagination, money (`{ amount, currency }` with a decimal-string amount), and ids. Prisma enums use `z.enum(ProductUnit)`.
- A failed check returns 400 `VALIDATION_FAILED`, with `details` listing each field (the issue's path joined with dots) and its message.
- The frontend's form schemas mirror these rules. When a rule changes, change both.

## Responses and errors
- Handlers return plain objects. One central response wrapper turns one item into `{ data }` and a `Paginated<T>` result (`{ items, meta }`) into `{ data, meta }`. 204 responses have no body. File downloads and health checks are left unwrapped.
- One central error handler renders the error envelope from `api-design.md`, with the request ID. It maps Prisma `P2002` (unique constraint) to 409 `CONFLICT`, Prisma `P2025` (record not found) to 404 `NOT_FOUND`, CASL's `ForbiddenError` to 403 `FORBIDDEN`, and Zod failures to 400 `VALIDATION_FAILED`. Anything unexpected becomes 500 `INTERNAL_ERROR`: logged with the stack, with a generic message to the client.
- Throw errors that carry a stable error code. Business-rule violations use a domain code with 422.

## Request context
- Each request gets a context (Node's `AsyncLocalStorage`, through the pack's tool) holding the request ID (from `X-Request-Id`, or a new UUID), the user, the CASL ability, and the tenant.
- Services, the Prisma tenant extension, logging, and auditing read from it. Don't pass the user through every function just for logging or auditing.

## Login (approach per project)
- Every route requires a signed-in user unless it's marked public. The tech design's ADR picks how users log in.
- The user is loaded on the server (id, roles, tenant, and scope such as warehouse IDs) and put in the request context. Never trust user details sent by the client.
- Permissions use CASL, never role checks in code (`authorization.md`).

## Configuration
- Env vars are read in one config module and checked with a Zod schema at startup, so a missing or invalid value stops the app. The rest of the code uses the typed config; no `process.env` anywhere else.

## Audit, events, and jobs
- Audited actions are marked declaratively on the route (a decorator or route option, per the pack), and the audit record is written after the action succeeds (`logging-monitoring.md`).
- Modules trigger side effects through in-process events (`stock.received` → low-stock check). Emit them after the database change commits, so listeners never act on rolled-back data.
- Scheduled jobs are idempotent and log their start, end, and outcome. In multi-tenant projects, a job runs inside an explicit tenant context.
- Each external system gets its own service wrapping its client, with timeouts, retries only for idempotent calls, and typed errors.

## Redis only when needed
- The default stack has no Redis. Scheduled jobs, caching, and rate limits run in process.
- In-process caches and rate limits are per container, which is fine with one API container.
- A project adds Redis only when the tech design needs it, with an ADR: for queues (BullMQ), a cache shared by several API containers, or shared rate limits. The Compose setup is in `docker-deployment.md`.

## Also required
- Rate limits on login, signup, password reset, OTP, and other abuse-prone routes (`security.md`).
- Health endpoints (`logging-monitoring.md`).
- API docs: Swagger UI at `/api/docs`, generated from the code and disabled in production. `docs/api/openapi.yaml` stays the contract; when an endpoint has to change, update it in the same PR.
- Clean shutdown: when the container stops, finish in-flight requests and close database connections.
