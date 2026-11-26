# 0006. Background jobs: in-process scheduler with a run log, no Redis

- **Status:** Accepted
- **Date:** 2026-11-24

## Context
The PRD needs one business job: the daily reminder digest (F4). It must survive email outages (AC-13.4) and must not send twice. Housekeeping adds a few nightly jobs. There's one API container. `backend.md` says to add Redis only when needed, and `pg-boss` needs an ADR.

## Decision
- Jobs run in the API container with `@nestjs/schedule` (`@Cron`, time zone Asia/Manila).
- A `job_runs` table stores one row per (job name, run date) with status (`RUNNING`, `SENT`, `NOTHING_TO_SEND`, `FAILED`), attempts, and last error. A unique constraint makes the daily run idempotent.
- The digest runs at 07:00, then every 30 minutes until 18:00. It does nothing once the day's row is `SENT` or `NOTHING_TO_SEND`. Each attempt tries SMTP up to 3 times with backoff.
- Nightly jobs: vehicle status check, session cleanup, orphan upload cleanup.

## Consequences
- No Redis and no new library. Retries and idempotency are visible in one table, and the Admin settings page shows the last run.
- Jobs only run while the API container runs. The retry ticks cover a restart during the morning.
- Running two API containers would need a leader lock (e.g. a PostgreSQL advisory lock) or a move to `pg-boss`, in a new ADR.

## Alternatives considered
- **`pg-boss`:** a durable queue in PostgreSQL. More than one daily job needs.
- **BullMQ with Redis:** adds a service for no current need.
