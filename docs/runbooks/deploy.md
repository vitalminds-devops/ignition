# Run and deploy Ignition

> Status: Draft · Version 0.3 · Updated 2026-12-15 · Owner: DevOps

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

Use the [external PostgreSQL procedure](external-postgres.md) for `ignition-staging.myfi.com.ph` and `ignition.myfi.com.ph`. It covers the database and storage checks, exact staging rollout, and rollback. The database steps below are for the dedicated PostgreSQL option.

The deploy operator runs the server commands from the Ignition checkout. Use a staging commit with a passing **Ignition CI** check and complete UAT before promoting to `main`. Use the approved release tag for production and the same API, web, and migration images tested on staging. Record the staging image tag and image IDs so the production host can verify it has the same images before migrating.

### 1. Provision the host

Start with these read-only checks on Ubuntu. Confirm Docker Engine and the Compose plugin are reachable, identify existing stacks and their published ports, and check available space and memory. The production sizing starting point is 2 vCPU, 4 GB RAM, and 80 GB disk. If `docker info` fails, check daemon status and operator access before continuing.

```bash
docker info --format '{{.OSType}} {{.Architecture}} {{.DockerRootDir}}'
docker compose version
docker compose ls
docker ps --format 'table {{.Names}}\t{{.Ports}}'
sudo ss -lntup '( sport = :80 or sport = :443 )'
docker volume ls
df -h / "$(docker info --format '{{.DockerRootDir}}')"
free -h
```

1. If Caddy can own the ports, point the environment's DNS A record at the VPS. Add AAAA only if the server is reachable over IPv6. Allow inbound TCP 80 and 443 through the provider and host network controls, and UDP 443 for HTTP/3. The checked-in Compose file publishes all three bindings. Inspect Docker's published ports and the provider firewall even when UFW is active. Keep PostgreSQL, the API, and the web process on the Compose network.
2. If Nginx Proxy Manager or another service owns 80 or 443, leave it running. The server owner needs to confirm which service owns public HTTPS and certificates, what private address it can forward to, and how the request host, scheme, and client IP will reach the API. The direct-Caddy configuration uses one trusted proxy hop. Resolve and test the ingress arrangement before starting the stack on that host.
3. Create the checkout and its private root `.env` using [the deployment template](../../deploy/.env.example). Restrict file permissions to the deploy operator (`chmod 600 .env`). Set a unique Compose project name for each environment.

For a dedicated PostgreSQL deployment, set `COMPOSE_FILE=docker-compose.yml:docker-compose.postgres.yml` in the root `.env`, enable the `POSTGRES_*` settings, and point both database URLs at `postgres:5432` with their respective credentials. Set `DOMAIN`, `APP_ORIGIN`, and the project name for that deployment. Keep this Compose file selection for backup, restore, and rollback commands.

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
| SMTP settings | Replace the template's Mailpit values with the environment's SMTP settings. Staging sets `MAIL_REDIRECT_TO` to an allowlisted test address. For a disposable test without email, leave `MAIL_TRANSPORT` empty. Mailpit requires the optional `dev` profile. |

From the checkout, run `docker compose config --quiet` to validate interpolation without printing resolved credentials. Success produces no output. Check the root `.env` and shell overrides if it fails. Validate the mounted Caddyfile with `docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`. This starts a one-off validation container without publishing ports. Expect `Valid configuration`.

PostgreSQL creates the runtime role on the first start of an empty volume. Changing the bootstrap passwords later requires a database credential rotation. Confirm the effective project name and attached volumes against the existing deployment before starting PostgreSQL.

The default Compose stack stores attachments in the private uploads volume. [ADR-0011](../adr/0011-minio-upload-storage.md) defines the MinIO option. To use existing MinIO, configure `FILE_STORAGE_DRIVER=s3` and `S3_*` and follow the [attachment reconciliation and recovery procedure](external-postgres.md#reconcile-attachments). Review the [legacy migration handoff](legacy-migration-handoff.md) separately if production requires historical business data.

### 2. Back up an existing deployment

For an update, record the running image tag, current source SHA, and whether the release includes a migration. You can build or load the candidate images from §3 before the maintenance window. Run this backup from the current checkout with the current image tag. During the window, stop the API and pause any separate import or file-writing jobs before taking the database dump and uploads archive. Keep writes paused through migration and restart. A file can be deleted between the dump and archive even when the release itself does not change file storage.

```bash
(
  set -eu
  umask 077
  docker compose stop api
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
)
```

The stop command takes the API offline. The archive command starts a one-off container with the same uploads volume while the API service is stopped. Check that both files exist and that both archive listing commands exit successfully. Stop on any error and resolve it before migrating. Copy backups off the VPS using the encrypted destination described in [backup and restore](backup-restore.md), which also covers the nightly job and restore drill. Skip this section on a first deployment with no existing data.

### 3. Prepare images, migrate, seed, and start

For staging, replace `VERIFIED_SHA` with the approved commit on `staging`. Run each command in order and stop on the first failure. Keep the previous images available for rollback.

```bash
git fetch origin staging
git merge-base --is-ancestor VERIFIED_SHA origin/staging
git switch --detach VERIFIED_SHA
export IMAGE_TAG="$(git rev-parse HEAD)"
docker compose config --quiet
docker compose --profile tools build api web migrate
```

`merge-base` succeeds silently when the SHA belongs to `staging`. The build prepares the three tagged images. For production, check out the approved release tag, use the staging-tested `IMAGE_TAG`, and load or otherwise make those images available on the production Docker Engine. If moving them as an archive, use `docker image save` on staging and `docker image load` on production. Run `docker image inspect --format '{{.Id}}' "ignition-api:$IMAGE_TAG" "ignition-web:$IMAGE_TAG" "ignition-migrate:$IMAGE_TAG"` on both hosts and confirm that the IDs match. If the release contains application or migration changes beyond the tested commit, test that candidate on staging first.

After the three images are ready, run the same database steps in either environment.

```bash
docker compose up -d --wait postgres
docker compose run --rm migrate
```

Run the steps in order and stop on any failure. `up --wait postgres` returns once PostgreSQL is healthy. If it fails, check `docker compose ps` and `docker compose logs --tail=100 postgres`. The migration container runs `prisma migrate deploy` with the owner URL. Expect applied migrations or `No pending migrations to apply`. If it fails, check the owner URL, database initialization, and migration error before starting the API. On the first deployment, initialize the system and first Admin with the same image and the restricted runtime URL.

```bash
docker compose run --rm migrate pnpm run db:seed
```

The seed exits successfully when it creates the Admin or finds an existing Admin. On a fresh database, check the runtime URL and temporary Admin credentials if the seed fails. Start the stack and verify it is healthy.

```bash
docker compose up -d --no-build --wait --wait-timeout 180
docker compose ps
```

Expect PostgreSQL, API, web, and Caddy to be healthy. If any service fails, inspect `docker compose logs --tail=100 SERVICE`. Caddy's container check probes its local admin endpoint. The next step checks public routing and HTTPS. Record the deployed SHA, image tag, and migration result. Keep `IMAGE_TAG` set to the deployed image tag in the server's deployment configuration for later Compose commands.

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

Open the site in a clean browser session and sign in as an Admin. On the first deployment, change the seeded Admin's temporary password and verify the Dashboard opens. Store the new password via the team's credential handoff and remove the temporary seed password from the server configuration. On staging, upload a synthetic attachment, open it as an authorized user, and confirm a test user without access cannot open it. Recreate the API with `docker compose up -d --no-build --force-recreate --wait api`, then verify the same attachment still opens. Record the URL, deployed SHA, health results, and Admin smoke result with the release.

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

## Change log

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-11 | Document development deployment and smoke checks, including VPS, DNS, backups, monitoring, and rollback (#15). |
| 0.2 | 2026-12-11 | Document nightly off-site backups, restore drills, and incident response. See ADR-0009 (#59). |
| 0.3 | 2026-12-15 | Document the external PostgreSQL deployment path, the dedicated PostgreSQL option, and attachment reconciliation (#211). |
