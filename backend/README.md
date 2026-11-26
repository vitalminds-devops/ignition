# VMS backend

Use Node.js 24 and the pnpm version pinned in `package.json`. Run `pnpm install --frozen-lockfile` from this directory.

Set `APP_ORIGIN` to the frontend origin, for example `http://localhost:3000`. Set `UPLOADS_DIR` to an existing, writable absolute directory. Optional settings include `NODE_ENV` and `LOG_LEVEL`.

Run `pnpm run start:dev` for the API on port 3001. Swagger opens at `/api/docs` outside production. Check `/api/health/live` and `/api/health/ready` directly.

- Typecheck with `pnpm exec tsc --noEmit`.
- Lint with `pnpm run lint`.
- Run unit tests with `pnpm exec vitest run` and HTTP tests with `pnpm run test:e2e`.
- Compile with `pnpm run build`.

See the [API contract](../docs/api/api-spec.md) and [technical design](../docs/tech-design.md).
