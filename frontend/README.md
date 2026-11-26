# VMS frontend

Use Node.js 24 and the pnpm version pinned in `package.json`. Run `pnpm install --frozen-lockfile` in this directory.

- Set `API_INTERNAL_URL` to an absolute API base, for example `http://localhost:3001/api/v1` locally.
- Set `NEXT_PUBLIC_API_URL` to the browser API base before running or building. It defaults to `/api/v1` for same-origin deployments. When running the apps directly on separate ports, use `http://localhost:3001/api/v1`.

Run `pnpm run dev` for the frontend on port 3000. The web health route is `/healthz`.

- Typecheck with `pnpm exec tsc --noEmit` and lint with `pnpm run lint`.
- Run unit and component tests with `pnpm exec vitest run`.
- Install browser binaries with `pnpm exec playwright install chromium firefox webkit`. Run `pnpm exec playwright test` for the standard device set. Set `PLAYWRIGHT_FULL=1` to include desktop Firefox and WebKit. Set `PLAYWRIGHT_BASE_URL` to target an already running build.
- Build the standalone output with `pnpm run build`.

See the [UI flows](../docs/ui-flows.md) and [API contract](../docs/api/api-spec.md).
