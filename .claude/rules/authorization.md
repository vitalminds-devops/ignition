---
paths:
  - "backend/**"
---

<!-- Team standard · v1.1 · 2026-11 -->

# Authorization standards (CASL)

How a user logs in is chosen per project in the tech design. What a signed-in user may do is always decided with CASL: `@casl/ability` for the rules, and `@casl/prisma` so the same rules check single records and filter database queries. The backend pack shows how to wire this into its framework.

## Actions and subjects
- **Actions:** `manage` (any action), `create`, `read`, `update`, `delete`, plus the domain verbs the PRD needs, such as `approve`, `post`, or `export`. Declared once, as a union type, in `src/authz/actions.ts`.
- **Subjects:** Prisma model names (`'Product'`, `'StockMovement'`), named subjects for things that aren't tables (`'StockReport'`), and `'all'`.
- Only a super-admin or platform role gets `manage` on `'all'`.
- The API spec lists each endpoint's permission as an action plus a subject, e.g. `update Product`.

## Where the rules come from
Each project's tech design picks one source, with an ADR. Whatever the source, one `AbilityFactory` in `src/authz/` turns it into an ability for the current user, and the rest of the code asks the ability, never the role.

| Source | Where the rules live | Fits |
|---|---|---|
| Code | `src/authz/role-permissions.ts`: one function per role that adds `can` and `cannot` rules | Fixed roles; every change goes through a PR |
| Database | `roles` and `role_permissions` tables holding CASL rules as JSON, with placeholders like `${user.id}` filled in when the ability is built | Admins manage roles in the app |
| Code plus extras | Code roles, plus `user_permissions` rows merged in | Fixed roles with per-user exceptions |

- Database rules are checked with a Zod schema when saved (known actions, subjects, and fields only), cached in memory briefly, cleared when a role changes, and every change goes to the audit log. Only users who can `manage` `'Role'` may change them.
- Prefer granting less over using `cannot`. When you do use `cannot`, add `.because('…')` so the 403 message explains why.

## Prisma setup (Prisma 7)
- Prisma 7's `prisma-client` generator writes the client to a custom folder, so `@casl/prisma` is used through one wrapper, `src/authz/casl-prisma.ts`. It re-exports `accessibleBy` and `createPrismaAbility` from `@casl/prisma/runtime`, and defines `AppAbility` and `AppSubjects` from the generated client's types.
- The one Prisma client (`database-prisma.md`) includes `createCaslExtension()` from `@casl/prisma`, so a query the user can't access returns no rows instead of throwing.
- Conditions use Prisma's `where` syntax. They can't test JSON or list columns for equality (use `has`, `hasSome`, or `hasEvery`), and relation conditions need `some`, `every`, `none`, `is`, or `isNot`.
- Check the installed `@casl/ability`, `@casl/prisma`, and Prisma versions before changing this setup; their APIs have changed across major versions.

## Three layers of checks
**1. Route.** Every route declares what it needs, and the backend enforces it before the handler runs:
- a permission: an action plus a subject, such as update Product (the user can update at least some products);
- any signed-in user, for the few routes everyone may call, such as `GET /auth/me`;
- public: no login needed (login, health checks).

A route that declares none of these is rejected, so a forgotten check fails closed. The ability is built once per request and kept in the request context (`backend.md`). The backend pack names the decorators, middleware, or options that do this.

**2. Record.** Services check the record, because only they see it:
- Lists: `where: { AND: [accessibleBy(ability, 'read').ofType('Product'), filters] }`.
- One record: put `accessibleBy(ability, 'read').ofType('Product')` in the `where`. No row means 404 `NOT_FOUND`, whether the record doesn't exist or the user can't see it.
- Changes: after loading the record, call `ForbiddenError.from(ability).throwUnlessCan('update', subject('Product', product))`. Prisma results carry no type, so always wrap them with `subject()`.
- The central error handler turns CASL's `ForbiddenError` into 403 `FORBIDDEN`.

**3. Field.** See field-level rules below.

## Ownership and scope
Write these as conditions on the rule, never as `if` statements in services:

```ts
can('update', 'PurchaseRequest', { createdById: user.id, status: 'DRAFT' }); // own drafts only
can('read', 'Stock', { warehouseId: { in: user.warehouseIds } });            // own warehouses only
```

- Tables with ownership rules have an indexed `createdById`, or a domain owner field such as `assigneeId`.
- Scope values (warehouse IDs, branch IDs) come from the user's record on the server, never from the request.

## Field-level rules

```ts
can('read', 'Product', ['id', 'sku', 'name', 'unit', 'reorderLevel']); // staff: no cost price
can('read', 'Product');                                                 // managers: every field
can('update', 'Order', ['notes'], { status: 'APPROVED' });              // only notes once approved
```

- **Reading:** build the Prisma `select` from the fields the user may read (`permittedFieldsOf` from `@casl/ability/extra`), so hidden fields are never even loaded. The response omits them, and the API spec marks which fields depend on permissions.
- **Writing:** for each field in the parsed input, check `ability.can('update', subject('Order', order), field)`. If any fail, reject the request with 403 `FORBIDDEN` and list those fields in `details`.

## Multi-tenant projects
Isolation is automatic and fails closed:
- The tenant comes from the signed-in user on the server and goes into the request context. Never take a tenant ID from the body, query, or headers.
- Every rule on a tenant-owned subject includes `tenantId: user.tenantId`.
- A Prisma client extension adds the tenant to every query on tenant-owned models: a filter on reads, updates, and deletes, and the value on creates. A tenant-owned query with no tenant in the context throws.
- Jobs and scripts without a user run inside an explicit tenant context, one tenant at a time.
- Work across tenants (platform admin, seeds) uses a separate unscoped client that only code in `src/platform/` may use, and needs an ADR.
- Another tenant's records return 404, never 403, so callers can't tell they exist.
- PostgreSQL row-level security isn't used by default. A project that needs it records that in an ADR.

## Rules for the frontend
- `GET /api/v1/auth/me` (any signed-in user) returns `{ data: { user, rules } }`, where `rules` is `packRules(ability.rules)` from `@casl/ability/extra`. The frontend uses them for subject and field checks only, to show or hide things; the API still checks every request.
- Where the UI needs a per-record decision (edit only your own drafts), that record's response includes `allowedActions`, such as `["update"]`, worked out on the server with the same ability.
- When a user's roles or permissions change, the frontend fetches `/auth/me` again.

## Tests
- A permission matrix per subject: unit tests of `AbilityFactory` for every role, covering allowed and denied actions, conditions (own record vs someone else's, in scope vs out of scope), and fields.
- API tests per endpoint: 401 without a login, 403 for a role without the permission, 404 for a record the rules hide, hidden fields missing from responses, and forbidden fields rejected on write.
- Multi-tenant projects: for every tenant-owned endpoint, a test proving tenant A can't read or change tenant B's records.
