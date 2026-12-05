# Run and deploy Ignition

> Status: Draft · Version 0.1 · Updated 2026-11-27 · Owner: DevOps

## Windows development

Use a commit on `development` with a successful `Ignition CI` run. Install Node.js 24 and pnpm, start local PostgreSQL, and use pgAdmin to manage `ignition_dev` and the separate `ignition_test` database. Follow the [backend setup](../../backend/README.md) to configure connection strings and the Git-ignored uploads folder, apply the existing migration, seed the first Admin, and start the API. Use the [frontend setup](../../frontend/README.md) to start the web app.

From PowerShell, check that all three endpoints return HTTP 200 and JSON containing `"status":"ok"`.

```powershell
$urls = @(
  'http://localhost:3000/healthz'
  'http://localhost:3001/api/health/live'
  'http://localhost:3001/api/health/ready'
)
foreach ($url in $urls) {
  $response = Invoke-RestMethod -Uri $url -TimeoutSec 10 -ErrorAction Stop
  if ($response.status -ne 'ok') { throw "Health check failed for $url" }
  Write-Output "$url OK"
}
```

Open `http://localhost:3000` in Chrome or Edge. Sign in as the seeded Admin, change the temporary password, and confirm the empty Dashboard opens. Record the local smoke results in [#15](https://github.com/vitalminds-devops/ignition/issues/15). Manual checks cover the Windows workflow in place of Uptime Kuma.

## Docker deployment for staging and production

The deploy operator runs the server commands from the Ignition checkout. Use a tested commit for `staging` and the approved release for `main`. Use the same tested app images when promoting staging to production.

### 1. Provision the host

1. Provision the Ubuntu VPS with Docker Engine and the Compose plugin. Give the deploy operator access to the private GitHub repository and the Docker daemon.
2. Point the environment's DNS name at the VPS. Use an AAAA record only if the server is reachable over IPv6. Allow inbound TCP 80 and 443 for Caddy and UDP 443 if HTTP/3 is wanted. Keep PostgreSQL, the API, and the web process on the Compose network.
3. Check whether another service binds 80 or 443. If an existing proxy owns them, resolve the ingress arrangement with the server owner before starting the stack.
4. Create the checkout and its private root `.env` using [the deployment template](../../deploy/.env.example). Restrict file permissions to the deploy operator. Set a unique Compose project name for each environment.

For an existing deployment, keep its current `COMPOSE_PROJECT_NAME`, `POSTGRES_USER`, `POSTGRES_DB`, and connection strings. If the deployment used the former default project name, set `COMPOSE_PROJECT_NAME=vms` explicitly before deploying Ignition. This keeps Compose attached to the existing database and uploads volumes. Keep any existing `SESSION_COOKIE_NAME` override to preserve active sign-ins.

| Settings | Server values |
|---|---|
| `DOMAIN`, `APP_ORIGIN` | The environment's DNS name and full HTTPS origin, without a trailing slash |
| `POSTGRES_USER`, `POSTGRES_DB` | `ignition_owner` and the environment's database name |
| `POSTGRES_PASSWORD`, `POSTGRES_APP_PASSWORD` | Two generated passwords |
| `DATABASE_URL`, `MIGRATION_DATABASE_URL` | The internal `postgres:5432` database URLs for `ignition_app` and `ignition_owner`, respectively. Percent-encode any reserved URL characters in the passwords. |
| `NODE_ENV`, `TRUST_PROXY_HOPS` | `production` and `1` for the private API behind Caddy |
| `NEXT_PUBLIC_API_URL`, `API_INTERNAL_URL` | `/api/v1` and `http://api:3001/api/v1` |
| `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` | First Admin and a generated temporary password of 10–64 characters that excludes the username |
| SMTP settings | Use the environment's SMTP configuration. Staging redirects to an allowlisted test address. |

Use `docker compose config --quiet` to check interpolation without printing resolved credentials. PostgreSQL initializes the runtime role on the first start of an empty volume. Changing the bootstrap credentials in `.env` later requires a database credential rotation.

### 2. Back up an existing deployment

For an update, record the running image tag, current source SHA, and whether the release includes a migration. Before migrating an existing database, capture a PostgreSQL custom-format dump. If the release touches stored files, pause writes while taking the database and uploads backups so they represent the same state.

```bash
umask 077
backup_dir="$HOME/ignition-backups"
backup_stamp="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup_dir"
db_dump="$backup_dir/ignition-$backup_stamp.dump"
uploads_archive="$backup_dir/ignition-$backup_stamp-uploads.tar"

docker compose exec -T postgres sh -ec \
  'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  > "$db_dump"
docker compose exec -T postgres pg_restore --list < "$db_dump" > /dev/null
docker compose run --rm --no-deps -T --entrypoint tar api \
  -C /app/uploads -cf - . > "$uploads_archive"
tar -tf "$uploads_archive" > /dev/null
```

Stop if a backup or archive check fails. Copy backups off the VPS, schedule nightly off-site database and uploads backups, and test restores periodically on an isolated stack. Skip the backup commands on the first deployment when there is no existing data.

### 3. Prepare images, migrate, seed, and start

For staging, replace `VERIFIED_SHA` with the approved commit on `staging`. Keep the previous images available for rollback. For production, check out the approved release and make the corresponding staging-tested images available before running Compose. Use their image tag and omit the staging build.

```bash
git fetch origin staging
git merge-base --is-ancestor VERIFIED_SHA origin/staging
git switch --detach VERIFIED_SHA
export IMAGE_TAG="$(git rev-parse HEAD)"
docker compose config --quiet
docker compose --profile tools build api web migrate
docker compose up -d --wait postgres
docker compose run --rm migrate
```

Run the steps in order and stop on any failure. The migration container runs `prisma migrate deploy` with the owner URL. On the first deployment, initialize the system and first Admin with the same image and the restricted runtime URL.

```bash
docker compose run --rm migrate pnpm run db:seed
```

Start the stack and verify it is healthy.

```bash
docker compose up -d --no-build --wait --wait-timeout 180
docker compose ps
```

Record the deployed SHA, image tag, and migration result. Keep `IMAGE_TAG` set to the deployed SHA in the server's deployment configuration for later Compose commands.

### 4. Verify HTTPS and initial access

Set `site_origin` to the deployment's HTTPS origin. Run these checks from a machine outside the VPS and confirm each response is HTTP 200 with an `ok` status.

```bash
site_origin=https://staging.ignition.example.com
(
  set -e
  for path in /healthz /api/health/live /api/health/ready; do
    printf '%s\n' "$path"
    curl --fail --silent --show-error --max-time 10 "$site_origin$path"
    printf '\n'
  done
)
```

Open the site in a clean browser session and sign in as an Admin. On the first deployment, use the seeded account, change its temporary password, and verify the Dashboard opens. Store the new password via the team's credential handoff and remove the temporary seed password from the server configuration. Record the URL, deployed SHA, health results, and Admin smoke result with the release.

### 5. Roll back a failed deployment

For a failed application update with a schema compatible with the previous version, check out the recorded previous SHA, use its existing image tag, and rerun the smoke checks.

```bash
git switch --detach PREVIOUS_SHA
export IMAGE_TAG=PREVIOUS_IMAGE_TAG
docker compose up -d --no-build --wait --wait-timeout 180
docker compose ps
```

If a migration prevents the old application from running, keep application writes stopped. Have the database owner restore the verified pre-deploy database dump and matching uploads backup into isolated volumes first. Verify the previous app against the restored pair before switching traffic. Preserve the failed deployment volumes for diagnosis. For a failed first deployment, keep the volumes, inspect the failing service with `docker compose ps` and `docker compose logs`, and rerun only after correcting the cause.

See [Environments and deployment](../tech-design.md#10-environments-and-deployment), [Observability](../tech-design.md#11-observability), and [Milestone 0](../build-plan.md#m0-foundation).
