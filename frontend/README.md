# VMS frontend

Use Node.js 24 and the pnpm version pinned in `package.json`. Run `pnpm install --frozen-lockfile` in this directory.

For native Windows development, start the [API](../backend/README.md) first. From `frontend/`, copy [`.env.example`](.env.example) to `.env.local` once. Next.js loads it automatically. Both URLs point to `http://localhost:3001/api/v1`.

Run `pnpm.cmd run dev` in PowerShell and open `http://localhost:3000`. Use `localhost` consistently for the web and API URLs. The web health route is `/healthz`.

- Typecheck with `pnpm exec tsc --noEmit` and lint with `pnpm run lint`.
- Run unit and component tests with `pnpm exec vitest run`.
- Install browser binaries with `pnpm exec playwright install chromium firefox webkit`. Run `pnpm exec playwright test` for the standard device set. Set `PLAYWRIGHT_SUITE` to `chromium`, `firefox`, or `webkit` for that engine's full suite, with a fresh seeded stack for each run. Set it to `performance` for the throttled Pixel 7 trip. Use `PLAYWRIGHT_BASE_URL` to target an already running build. The performance suite requires the build URL and seed credentials.
- Build the standalone output with `pnpm run build`.

See the [UI flows](../docs/ui-flows.md) and [API contract](../docs/api/api-spec.md).
