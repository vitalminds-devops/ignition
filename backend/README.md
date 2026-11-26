# VMS backend

Use Node.js 24 and the pnpm version pinned in `package.json`. Run `pnpm install --frozen-lockfile` from this directory.

## Local PostgreSQL

From the repository root, supply `POSTGRES_PASSWORD` and `POSTGRES_APP_PASSWORD` in the shell and run `docker compose -f docker-compose.dev.yml up -d`. The dev database defaults to `vms_dev` on port 5432. Mailpit's local web UI is on port 8025 and SMTP listens on 1025.

In `backend/`, set `MIGRATION_DATABASE_URL` to the local database URL for the schema owner (default user `vms_owner`). Set `DATABASE_URL` to the URL for the `vms_app` login using its own password. Run `pnpm exec prisma migrate dev` for the local database.

Set `SEED_ADMIN_USERNAME` and `SEED_ADMIN_PASSWORD` for the first seed. Use a temporary password of 10–64 characters that does not contain the username. Run `pnpm run db:generate` and `pnpm run db:seed`. Seeding adds missing reference data and creates the first Admin when none exists. Later runs preserve existing accounts and settings.

## Run the API

Set `APP_ORIGIN` to the frontend origin, for example `http://localhost:3000`. Set `UPLOADS_DIR` to an existing, writable absolute directory. Optional settings include `NODE_ENV` and `LOG_LEVEL`.

Run `pnpm run start:dev` for the API on port 3001. Swagger opens at `/api/docs` outside production. Check `/api/health/live` and `/api/health/ready` directly.

- Generate Prisma Client with `pnpm run db:generate`, then typecheck with `pnpm exec tsc --noEmit`.
- Lint with `pnpm run lint`.
- Run unit tests with `pnpm exec vitest run`.
- Compile with `pnpm run build`.

## HTTP and database tests

Set `TEST_POSTGRES_PASSWORD` and `TEST_POSTGRES_APP_PASSWORD` in the shell. From the repo root run `docker compose -f docker-compose.test.yml up -d`. It starts a separate Postgres instance with database `vms_test` on host port 55432.

In `backend/`, supply `TEST_MIGRATION_DATABASE_URL` for `vms_owner` and `TEST_DATABASE_URL` for `vms_app`, both pointing to that local database. Run `pnpm run db:generate` and `pnpm run test:e2e`. The suite applies the checked-in SQL to a fresh schema and removes that schema after the tests.

See the [API contract](../docs/api/api-spec.md) and [technical design](../docs/tech-design.md).
