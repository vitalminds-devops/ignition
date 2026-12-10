# Ignition frontend

Use Node.js 24 and the pnpm version pinned at the repository root. Run `pnpm install --frozen-lockfile` from the root.

Use the [backend setup](../backend/README.md) to configure the root `.env`. The web app reads `API_INTERNAL_URL` and `NEXT_PUBLIC_API_URL` from it. Both point to `http://localhost:3001/api/v1` by default. Keep `NEXT_PUBLIC_*` values safe to publish because Next.js embeds them in the browser bundle.

Run `pnpm.cmd run dev` in PowerShell from the repository root to start both apps. Open `http://localhost:3000`. Use `localhost` consistently for the web and API URLs. The web health route is `/healthz`. Run the package commands below from `frontend/`.

- Typecheck with `pnpm exec tsc --noEmit` and lint with `pnpm run lint`.
- Run unit and component tests with `pnpm exec vitest run`.
- Install browser binaries with `pnpm exec playwright install chromium firefox webkit`. Run `pnpm exec playwright test` for the standard device set. Set `PLAYWRIGHT_SUITE` to `chromium`, `firefox`, or `webkit` for that engine's full suite, with a fresh seeded stack for each run. Set it to `performance` for the throttled Pixel 7 trip. Use `PLAYWRIGHT_BASE_URL` to target an already running build. The performance suite requires the build URL and seed credentials.
- Build the standalone output with `pnpm run build`.

See the [UI flows](../docs/ui-flows.md) and [API contract](../docs/api/api-spec.md).
