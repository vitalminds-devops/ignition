# Deploy VMS to the dev server

> Status: Draft · Version 0.1 · Updated 2026-11-27 · Owner: DevOps

This runbook covers the first development deployment (T-0.14) and subsequent updates. The developer runs the server commands from the VMS checkout. The target is a commit on `development` with a successful `VMS CI` run.

## 1. Provision the dev host

1. Provision the Ubuntu VPS with Docker Engine and the Compose plugin. Give the deploy operator access to the private GitHub repository and the Docker daemon.
2. Point the dev DNS name at the VPS. Use an AAAA record only if the server is reachable over IPv6. Allow inbound TCP 80 and 443 for Caddy and UDP 443 if HTTP/3 is wanted. Keep PostgreSQL, the API, the web process, and Mailpit on the Compose network.
3. Check whether another service binds 80 or 443. This Compose file binds both ports. If staging or an existing proxy already owns them, resolve the ingress arrangement with the server owner before starting the stack.
4. Create the dev checkout and its private `.env`. Use `.env.example` as the template and restrict file permissions to the deploy operator. Set a separate project name such as `vms-dev` so that the dev volumes and network are isolated.

| Settings | Dev values |
|---|---|
| `DOMAIN`, `APP_ORIGIN` | The dev DNS name and its full HTTPS origin, without a trailing slash |
| `POSTGRES_USER`, `POSTGRES_DB` | `vms_owner` and the dedicated dev database name |
| `POSTGRES_PASSWORD`, `POSTGRES_APP_PASSWORD` | Two generated passwords |
| `DATABASE_URL`, `MIGRATION_DATABASE_URL` | The internal `postgres:5432` database URLs for `vms_app` and `vms_owner`, respectively. Percent-encode any reserved URL characters in the passwords. |
| `NODE_ENV`, `TRUST_PROXY_HOPS` | `production` and `1` for the private API behind Caddy |
| `NEXT_PUBLIC_API_URL`, `API_INTERNAL_URL` | `/api/v1` and `http://api:3001/api/v1` |
| `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` | First Admin and a generated temporary password of 10–64 characters that excludes the username |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | `mailpit`, `1025`, `false` for dev mail capture |

Use `docker compose config --quiet` to check interpolation without printing resolved credentials. PostgreSQL initializes the runtime role on the first start of an empty volume. Changing the bootstrap credentials in `.env` later requires a database credential rotation.

## 2. Back up an existing deployment

For an update, record the running image tag, current source SHA, and whether the release includes a migration. Before migrating an existing database, capture a PostgreSQL custom-format dump. If the release touches stored files, pause writes while taking the database and uploads backups so they represent the same state.

```bash
umask 077
backup_dir="$HOME/vms-backups"
backup_stamp="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup_dir"
db_dump="$backup_dir/dev-$backup_stamp.dump"
uploads_archive="$backup_dir/dev-$backup_stamp-uploads.tar"

docker compose exec -T postgres sh -ec \
  'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  > "$db_dump"
docker compose exec -T postgres pg_restore --list < "$db_dump" > /dev/null
docker compose run --rm --no-deps -T --entrypoint tar api \
  -C /app/uploads -cf - . > "$uploads_archive"
tar -tf "$uploads_archive" > /dev/null
```

Stop if a backup or archive check fails. Copy backups off the VPS, schedule nightly off-site database and uploads backups, and test restores periodically on an isolated stack. Skip the backup commands on the first deployment when there is no existing data.

## 3. Build, migrate, seed, and start

Fetch the repository and replace `VERIFIED_SHA` with the full commit SHA from the successful development CI run. Keep the previous images available for rollback.

```bash
git fetch origin development
git merge-base --is-ancestor VERIFIED_SHA origin/development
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

Start the dev stack and verify it is healthy.

```bash
docker compose --profile dev up -d --no-build --wait --wait-timeout 180
docker compose --profile dev ps
```

Record the deployed SHA, image tag, and migration result. Keep `IMAGE_TAG` set to the deployed SHA in the server's deployment configuration for later Compose commands.

## 4. Verify HTTPS and initial access

Set `dev_origin` to the real dev HTTPS origin. Run these checks from a machine outside the VPS and confirm each response is HTTP 200 with an `ok` status.

```bash
dev_origin=https://dev.vms.example.com
(
  set -e
  for path in /healthz /api/health/live /api/health/ready; do
    printf '%s\n' "$path"
    curl --fail --silent --show-error --max-time 10 "$dev_origin$path"
    printf '\n'
  done
)
```

Open the dev URL in a clean browser session. On the first deployment, sign in as the seeded Admin, confirm that opening `/dashboard` still requires a password change, then change the temporary password. Confirm that the empty Dashboard appears with the office navigation. Store the new password via the team's credential handoff and remove the temporary seed password from the server configuration after the smoke test.

In Uptime Kuma, add HTTPS monitors for the dev sign-in page, `/healthz`, `/api/health/live`, and `/api/health/ready` at 60-second intervals. Enable the team notification channel, send a test notification, and verify that the monitors report Up.

Record the dev URL, deployed SHA, UTC time, each health result, the Admin smoke result, and the Uptime Kuma monitor and notification results in #15. Keep credentials out of the issue and screenshots.

## 5. Roll back a failed deployment

For a failed application update with a schema compatible with the previous version, check out the recorded previous SHA, use its existing image tag, and rerun the smoke checks.

```bash
git switch --detach PREVIOUS_SHA
export IMAGE_TAG=PREVIOUS_IMAGE_TAG
docker compose --profile dev up -d --no-build --wait --wait-timeout 180
docker compose --profile dev ps
```

If a migration prevents the old application from running, keep application writes stopped. Have the database owner restore the verified pre-deploy database dump and matching uploads backup into isolated volumes first. Verify the previous app against the restored pair before switching traffic. Preserve the failed deployment volumes for diagnosis. For a failed first deployment, keep the volumes, inspect the failing service with `docker compose ps` and `docker compose logs`, and rerun only after correcting the cause.

See [Environments and deployment](../tech-design.md#10-environments-and-deployment), [Observability](../tech-design.md#11-observability), and [Milestone 0](../build-plan.md#m0-foundation).
