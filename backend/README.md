# VMS backend

Use Node.js 24 and the pnpm version pinned in `package.json`. Run `pnpm install --frozen-lockfile` from this directory.

## Local PostgreSQL

Run PostgreSQL directly on Windows and use pgAdmin to manage it. Create `vms_dev` owned by the login role `vms_owner`. Give that role permission to create Prisma's shadow database. Create a separate login `vms_app` for the API. The foundation migration grants its table permissions.

From `backend/`, copy [`.env.example`](.env.example) to `.env.local` once. Fill in both connection strings using the passwords and port from your PostgreSQL setup. Keep `.env.local` private.

```powershell
Copy-Item .env.example .env.local
```

Create the Git-ignored `uploads` folder at the repository root. From `backend/`, run this command and set `UPLOADS_DIR` in `.env.local` to the absolute path it prints. Use forward slashes in the value.

```powershell
(New-Item -ItemType Directory -Force -Path ..\uploads).FullName.Replace('\', '/')
```

After filling in `.env.local`, initialize the database from `backend/` using Node.js 24. Stop if the migration fails.

```powershell
node --env-file=.env.local .\node_modules\prisma\build\index.js migrate dev
node --env-file=.env.local --run db:generate
```

For the first seed, set `SEED_ADMIN_USERNAME` and prompt for a temporary password of 10–64 characters that excludes the username. Later seeds preserve existing accounts and settings.

```powershell
$env:SEED_ADMIN_USERNAME = 'admin'
$env:SEED_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new(
  '', (Read-Host 'Temporary VMS Admin password' -AsSecureString)
).Password
try {
  node --env-file=.env.local --run db:seed
} finally {
  Remove-Item Env:SEED_ADMIN_PASSWORD
}
```

## Run the API

Run `node --env-file=.env.local --run start:dev` for the API on port 3001. Swagger opens at `/api/docs` outside production. Check `/api/health/live` and `/api/health/ready` directly. Use `http://localhost:3000` for `APP_ORIGIN` with the default web settings.

- Generate Prisma Client with `pnpm run db:generate`, then typecheck with `pnpm exec tsc --noEmit`.
- Lint with `pnpm run lint`.
- Run unit tests with `pnpm exec vitest run`.
- Compile with `pnpm run build`.

## HTTP and database tests

Set `TEST_POSTGRES_PASSWORD` and `TEST_POSTGRES_APP_PASSWORD` in the shell. From the repo root run `docker compose -f docker-compose.test.yml up -d`. It starts a separate Postgres instance with database `vms_test` on host port 55432.

In `backend/`, supply `TEST_MIGRATION_DATABASE_URL` for `vms_owner` and `TEST_DATABASE_URL` for `vms_app`, both pointing to that local database. Run `pnpm run db:generate` and `pnpm run test:e2e`. Each test file gets a fresh schema from the checked-in SQL and removes it after its tests.

See the [API contract](../docs/api/api-spec.md) and [technical design](../docs/tech-design.md).
