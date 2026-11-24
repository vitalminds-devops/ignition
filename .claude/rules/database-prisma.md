---
paths:
  - "backend/**"
  - "docs/data-model.md"
---

<!-- Team standard · v1.3 · 2026-11 -->

# Database and Prisma standards (PostgreSQL)

## Naming
- Models are PascalCase singular (`OrderItem`); fields are camelCase.
- PostgreSQL tables and columns are snake_case: `@@map("order_items")` (plural) on every model and `@map("created_at")` on every multi-word field.
- Enums: PascalCase name, UPPER_SNAKE_CASE values, `@@map("order_status")`.

## Standard columns
```prisma
model Order {
  id        String   @id @default(uuid()) @db.Uuid
  // domain fields…
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  @@map("orders")
}
```
- Every table has a UUID `id`, `createdAt`, and `updatedAt`. All timestamps are `timestamptz`.
- Soft delete (`deletedAt DateTime? @map("deleted_at") @db.Timestamptz(3)`) only when the PRD needs restore or history. Every query must then exclude soft-deleted rows.
- Multi-tenant apps: every tenant-owned table has an indexed `tenantId`, and the Prisma tenant extension filters every query by it (`authorization.md`).
- Tables with ownership rules have an indexed `createdById`, or a domain owner field such as `assigneeId`.

## Types
- Money: `Decimal @db.Decimal(18, 2)` (more scale only if the domain needs it), plus a currency column when more than one currency exists. Never `Float` for money.
- Strings with a real limit use `@db.VarChar(n)`; free text is plain `String`.
- Fixed sets of values are enums. `Json` only for data you never filter or join on.
- Emails are stored lowercased with a unique constraint.

## Relations and indexes
- Every relation sets `onDelete` on purpose: `Restrict` by default, `Cascade` only for children the parent owns.
- Index every foreign key (`@@index([orderId])`); PostgreSQL doesn't do it for you. Index the columns that list endpoints filter or sort on.
- Natural uniqueness is a constraint: `@@unique([tenantId, email])`.

## Migrations
- Schema changes need the dev's OK first. Then, from `backend/`: `pnpm exec prisma migrate dev --name {snake_case_description}` followed by `pnpm exec prisma generate`.
- Read the generated SQL before committing. Commit `prisma/migrations/{timestamp}_{name}/` together with the schema change.
- Never edit a migration that's been applied or committed; add a new one.
- Never run `prisma migrate reset`, `prisma db push`, or `prisma migrate deploy` yourself: reset wipes data, `db push` skips migration history, and deploy belongs to the release process. If `migrate dev` reports drift or offers a reset, stop and tell the dev.
- Breaking changes use expand → migrate → contract across releases: add the new column, backfill, switch the code, remove the old column in a later release. Call out data-loss risk in the plan and the PR.
- Backfills are SQL inside the migration or an idempotent script, reviewed like code.

## Queries
- One Prisma client, created in one place (the backend pack says where) with its extensions (CASL, plus the tenant filter in multi-tenant apps), is injected everywhere. Never create another, except the platform client described in `authorization.md`.
- `select` only the fields you need, and never sensitive ones.
- No queries inside loops (N+1): use `include`, `select`, or `where: { id: { in: ids } }`.
- Paginate every list (`skip`/`take` with a stable `orderBy`).
- Writes that must succeed or fail together go in `prisma.$transaction`.
- Raw SQL only through `$queryRaw` tagged templates, with a comment on why the query API wasn't enough.
- Investigate slow queries with `EXPLAIN ANALYZE` and fix them with an index migration.

## Seeding
- `prisma/seed.ts` is idempotent (`upsert`). It holds reference data (roles, statuses, settings) and fake dev data behind an environment check. Never real personal data.

## Versions
- Check the installed Prisma version in `backend/package.json` before changing generator, datasource, or client setup; these changed across recent major versions.
