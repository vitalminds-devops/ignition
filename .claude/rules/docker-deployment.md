---
paths:
  - "**/Dockerfile*"
  - "**/.dockerignore"
  - "**/docker-compose*.{yml,yaml}"
  - "**/compose*.{yml,yaml}"
  - "deploy/**"
  - "docs/runbooks/**"
---

<!-- Team standard · v1.4 · 2026-11 -->

# Docker and deployment standards

We run Docker Compose on our own Ubuntu servers (Docker Engine and CLI, no Docker Desktop). Servers need only Docker; pnpm runs inside the image builds. `development` deploys to the dev server, `staging` to the staging server, `main` to production. Devs deploy; Claude never connects to servers or deploys.

## Dockerfiles
- Multi-stage: dependencies → build → runtime. The runtime stage holds production dependencies and build output only.
- Base image: the official Node.js image on the current LTS major, pinned (`node:{major}-alpine` or `-slim`), matching `engines`.
- Build stages install pnpm at the version in `packageManager` (`npm install -g pnpm@{version}`). The runtime stage needs Node.js, not pnpm.
- Copy `package.json`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml` before the source so layers cache. Install with the pnpm store in a BuildKit cache: `RUN --mount=type=cache,id=pnpm,target=/var/cache/pnpm pnpm install --frozen-lockfile --store-dir /var/cache/pnpm`.
- Production dependencies come from their own stage with `pnpm install --prod --frozen-lockfile`, as in pnpm's Docker guide (pnpm.io/docker).
- Run as a non-root user (`USER node`), set `NODE_ENV=production`, `EXPOSE` the app port, and add a `HEALTHCHECK` on the health endpoint.
- Never copy `.env` files or bake secrets into images. Only public build-time values (the frontend's public env vars, like `NEXT_PUBLIC_*` or `VITE_*`) may be build args.
- `.dockerignore` excludes `node_modules`, build output, `.git`, `.env*`, tests, coverage, and docs.
- Backend: generate the Prisma client during the build. The image, or a dedicated migrate stage, must be able to run `prisma migrate deploy`.
- Frontend: the frontend pack defines the build output and runtime stage: a Node server (such as Next.js standalone output), or static files served by the reverse proxy for a single-page app.

## Compose
- One file per purpose: `docker-compose.yml` (server stack), `docker-compose.dev.yml` (local services such as PostgreSQL), `docker-compose.test.yml` (test database).
- Configuration comes from the server's `.env` through `env_file` or `environment`; `.env` is never committed, and `.env.example` lists every variable.
- `restart: unless-stopped`, a healthcheck on every service, and `depends_on` with `condition: service_healthy`.
- PostgreSQL uses a named volume and publishes no port (or binds to `127.0.0.1` when needed).
- Redis only when the tech design adds it: a named volume, no published port, a password from `.env`, and a healthcheck.
- Only the reverse proxy (Nginx or Caddy, with TLS) is public. App ports stay internal or bind to `127.0.0.1`; Docker-published ports bypass `ufw`.
- Log rotation on every service:
  ```yaml
  logging:
    driver: json-file
    options: { max-size: "10m", max-file: "5" }
  ```
- Set memory limits so one service can't starve the server.

## Images and releases
- Tag images with the release version or commit SHA (`app-backend:1.4.2`), not only `latest`, so rolling back is one command.
- The image tested on staging is the one promoted to production; only configuration differs.

## Deploy runbook (`docs/runbooks/deploy.md`)
1. Back up the database (`pg_dump`) before any production release that includes migrations.
2. Check out the release tag; build or pull the images.
3. Run `prisma migrate deploy` as a one-off container.
4. `docker compose up -d`, then confirm the health endpoints and run the smoke tests.
5. Rollback: start the previous image tag; restore from backup only if a migration can't be reversed.

- Backups run on a schedule, are copied off the server, and restores are tested regularly.
