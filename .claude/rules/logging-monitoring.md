---
paths:
  - "backend/**"
---

<!-- Team standard · v1.2 · 2026-11 -->

# Logging and monitoring standards

## Logs
- Structured JSON logs to stdout with pino, wired in by the backend pack; Docker collects them. No `console.log`.
- Levels: `error` needs attention, `warn` is unexpected but handled, `info` is business events plus one line per request, `debug` is off in production. Production runs at `info`.
- Every line carries the `requestId`; add `userId` and the relevant entity IDs when known.
- Business events are `info` with a stable event name and IDs, not payloads: `order.created`, `payment.failed`.
- Log an error once, where it's handled (the central error handler logs unhandled ones) with stack and context. Don't log and rethrow at every layer.

## Never log
- Passwords, tokens, cookies, `Authorization` headers, API keys, OTPs, full card or account numbers.
- Personal data: names, emails, phone numbers, addresses, government IDs.
- Request or response bodies (unless the dev approves for a specific, redacted case).
- Configure pino `redact` for headers and known sensitive fields; mask anything else before logging it.

## Request IDs
- Take `X-Request-Id` from the reverse proxy or generate a UUID, and keep it in the request context (`backend.md`). Return it in the response header and in error bodies, and pass it on to outbound calls.

## Health checks
- Two endpoints, built with the backend pack's health-check tool:
  - `GET /api/health/live`: the process is up; no dependency checks.
  - `GET /api/health/ready`: the database and critical dependencies are reachable.
- Both are public, reveal no internals, and are left out of request logging. Docker `HEALTHCHECK` and the uptime monitor use them.

## Monitoring and alerts
- Every environment has uptime checks on the public URL and the health endpoints, with alerts to the team channel. A self-hosted monitor such as Uptime Kuma fits our servers.
- If the project uses an error tracker (e.g. self-hosted Sentry or GlitchTip), send unhandled exceptions with the `requestId` and no personal data.
- Metrics are optional per tech design: a Prometheus `/metrics` endpoint reachable only from the internal network.

## Audit trail
- Security-sensitive actions (see `security.md`) are written to an append-only `audit_logs` table (actor, action, target, timestamp, request ID, and tenant in multi-tenant apps), not only to app logs. Audited routes are marked declaratively (`backend.md`). Permission changes are always audited.
