# Ignition backend

Use Node.js 24 and the pnpm version pinned at the repository root. Run `pnpm install --frozen-lockfile` from the root.

## Local PostgreSQL

Run PostgreSQL directly on Windows and use pgAdmin to manage it. For a fresh setup, create `ignition_dev` owned by the login role `ignition_owner`. Give that role permission to create Prisma's shadow database. Create a separate login `ignition_app` for the API. As a PostgreSQL administrator, run the following commands so the login inherits the privileges granted by the existing migrations.

```sql
CREATE ROLE vms_app NOLOGIN;
GRANT vms_app TO ignition_app;
```

If you already have a working PostgreSQL setup, keep its connection strings in the root `.env`. Existing login roles and databases continue to work. If local PostgreSQL runs in Compose, pass the existing project name with `-p` to keep using its volume. The previous default project name was `vms-dev`.

From the repository root, copy [`.env.example`](../.env.example) to `.env` once. Fill in both connection strings using the passwords and port from your PostgreSQL setup. Keep `.env` private. If you already have app-level `.env.local` files, move your values into the root file and put the old files aside before starting the apps.

```powershell
Copy-Item .env.example .env
```

Create the Git-ignored `uploads` folder from the repository root and set `UPLOADS_DIR` in `.env` to the absolute path it prints. Use forward slashes in the value.

```powershell
(New-Item -ItemType Directory -Force -Path uploads).FullName.Replace('\', '/')
```

After filling in the root `.env`, initialize the database from `backend/` using Node.js 24. Stop if the migration fails. Prisma reads `MIGRATION_DATABASE_URL` from the root file. Values already exported in your shell take precedence.

```powershell
pnpm exec prisma migrate dev
pnpm run db:generate
```

For the first seed, set `SEED_ADMIN_USERNAME` and prompt for a temporary password of 10–64 characters that excludes the username. Later seeds preserve existing accounts and settings.

```powershell
$env:SEED_ADMIN_USERNAME = 'admin'
$env:SEED_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new(
  '', (Read-Host 'Temporary Ignition Admin password' -AsSecureString)
).Password
try {
  pnpm exec prisma db seed
} finally {
  Remove-Item Env:SEED_ADMIN_PASSWORD
}
```

To start over locally, reset the database (this deletes all its data and reapplies the migrations; Prisma 7 no longer seeds during a reset), then run the seed above again. Check that the command names your local database before it runs.

```powershell
pnpm exec prisma migrate reset --force
```

## Run the API

Run `pnpm run start:dev` from `backend/` to start the API on port 3001. From the root, `pnpm dev` starts both apps. Swagger opens at `/api/docs` outside production. Check `/api/health/live` and `/api/health/ready` directly. Use `http://localhost:3000` for `APP_ORIGIN` with the default web settings.

- Generate Prisma Client with `pnpm run db:generate`, then typecheck with `pnpm exec tsc --noEmit`.
- Lint with `pnpm run lint`.
- Run unit tests with `pnpm exec vitest run`.
- Compile with `pnpm run build`.

## HTTP and database tests

On your local PostgreSQL server, use pgAdmin to create a separate database named `ignition_test` owned by `ignition_owner`. Both test URLs must use the same loopback host and port. In the root `.env`, set `TEST_MIGRATION_DATABASE_URL` for `ignition_owner` and `TEST_DATABASE_URL` for `ignition_app` using the test entries in the template.

```powershell
pnpm run db:generate
pnpm run test:e2e:local
```

The test runner applies the checked-in SQL to a separate temporary schema for each test file and removes that schema afterward. It prepares its own data, so the test database needs no manual migration or Admin seed.

See the [API contract](../docs/api/api-spec.md) and [technical design](../docs/tech-design.md).

## Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-11 | Document how the Prisma CLI loads its local environment and runs database commands (#88). |
| 0.1 | 2026-12-11 | Document the optional API port and its default of 3001. |
