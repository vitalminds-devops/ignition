# Load test (NFR-01, NFR-13)

A k6 scenario for the performance targets in test plan §6: 50 virtual users for 10 minutes over lists, vehicle profiles, the dashboard, and fuel-entry creates. A one-year export of every report type runs alongside them.

Targets (k6 thresholds; the run fails if one is missed):

- `p(95) < 500 ms` for API calls (`kind:api`)
- each one-year report under 10 s (`kind:report`, `max < 10000`)
- under 1% failed API calls and over 99% passed checks

Record each run in the test plan, §6.1.

## 1. Seed the volume dataset

The seed adds 300 vehicles, 100 users, and 5 years of checklists, fuel entries, job orders, car washes, compliance periods, and stock. Every row is tagged (`load.` usernames, `LOAD ` plates, `Load test ` names). It runs in about 4 minutes and adds about 320 MB.

Run it from `backend/`, on a machine that can reach the target database. `LOAD_DATABASE_URL` must use the **owner** role, because the wipe deletes rows the app role can't. It's read only from the environment, never from `.env`. `--database` must repeat the database name from the URL.

```bash
LOAD_DATABASE_URL='postgresql://{owner}:{password}@{host}:5432/{db}' \
LOAD_SEED_PASSWORD='{at least 12 characters}' \
  pnpm run db:seed:volume -- --database {db}
```

- It refuses to run in production, or if load-test data already exists.
- Job order numbers continue after the existing counter for each year, so they never collide with UAT data.
- On staging, the UAT seed stays as it is.

## 2. Run k6

Point `BASE_URL` at the API, and set `ORIGIN` to the app origin (`APP_ORIGIN`): login checks it.

```bash
# k6 installed locally (Windows: winget install k6 --source winget)
k6 run -e BASE_URL=http://localhost:3001/api/v1 -e ORIGIN=http://localhost:3000 \
  -e LOAD_SEED_PASSWORD='…' loadtest/k6/mixed.js

# or with Docker
docker run --rm -i -e BASE_URL=https://staging.ignition.{domain}/api/v1 \
  -e ORIGIN=https://staging.ignition.{domain} -e LOAD_SEED_PASSWORD='…' \
  grafana/k6:2.4.0 run - < loadtest/k6/mixed.js
```

Validated with k6 2.4.0. Optional: `-e VUS=50`, `-e DURATION=10m`, and `-e SESSION_COOKIE_NAME=ignition_session`.

- The scenario signs in 10 load users once in `setup()`, and the virtual users share those sessions. That stays under the login limits (20 per IP and 5 per username per 15 minutes), so wait 15 minutes between runs from the same machine.
- Each report's time is printed as `report {type}: 200 in {ms} ms`.

## 3. Wipe

```bash
LOAD_DATABASE_URL='…' pnpm run db:wipe:volume -- --database {db}
```

This deletes every tagged row in one transaction, including the fuel entries k6 created and the load users' sessions and audit entries. Job order counters keep their higher values, so later numbers skip ahead.

## CI
The `Load test` workflow (`.github/workflows/load-test.yml`) seeds a fresh PostgreSQL, starts the built API, and runs this scenario with k6 2.4.0 in Docker. It runs weekly, on demand from the Actions tab, and on PRs that change the load test. The k6 summary and the API log are saved as the `load-test-results` artifact for 30 days. GitHub runners aren't the staging server, so treat it as a regression check, not the NFR-01 sign-off.
