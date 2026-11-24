<!-- Team standard · v1.3 · 2026-11 -->

# Security standards

## Secrets and config
- Secrets live only in environment variables on each server and dev machine. Never in code, git, images, logs, or the frontend bundle. `.env.example` lists the names with placeholder values.
- Validate required env vars at startup and fail fast when one is missing.
- A leaked secret (committed, logged, pasted) must be reported so it gets rotated; deleting the commit isn't enough.

## Input and data access
- Validate every external input at the boundary: body, query, params, headers, files, webhooks. Whitelist fields and reject unknown ones (Zod `strictObject`).
- Database access only through Prisma's query API or `$queryRaw` tagged templates. Never `$queryRawUnsafe` or `$executeRawUnsafe` with user input.
- Never build shell commands, file paths, or URLs from user input without strict validation. Allowlist outbound URLs that come from users (SSRF).

## Authentication and authorization
- The auth approach is chosen per project in the tech design (with an ADR). These rules apply whichever approach is chosen.
- Secure by default: every endpoint requires authentication unless it's explicitly marked public.
- Authorize every request on the server with CASL (`authorization.md`): the action, plus the record's ownership, scope, and tenant, and the fields (no IDOR). Never trust user, role, or tenant IDs sent by the client.
- Stored passwords: argon2id or bcrypt (cost 12 or more), never logged or returned. Reset and verification tokens are random, single-use, and short-lived.
- Cookie-based auth: `HttpOnly`, `Secure`, `SameSite=Lax` or `Strict`, plus CSRF protection on state-changing requests. Token-based auth: short-lived access tokens and rotating refresh tokens. Never keep tokens in `localStorage`.
- Rate-limit login, signup, password reset, OTP, and other abuse-prone endpoints (the backend pack names the tool).

## Personal and financial data
- Handle personal data per the Data Privacy Act of 2012 (RA 10173): collect only what's needed, restrict access by role, never log it, and delete it when its retention period ends.
- Mask personal and financial identifiers in the UI and logs (e.g. show only the last 4 digits).
- Keep an audit trail (actor, action, target, time) for sensitive actions: permission changes, financial transactions, data exports, deletions.

## HTTP and browser
- Production runs on HTTPS only, with TLS at the reverse proxy and HSTS on.
- Backend: security headers (e.g. `helmet`), a CORS allowlist from env (never `*` with credentials), and request body size limits.
- Frontend: security headers (CSP where feasible, `frame-ancestors`, `Referrer-Policy`). No secrets in public env vars (the ones bundled into the browser, like `NEXT_PUBLIC_*` or `VITE_*`). Never render unsanitized HTML (`dangerouslySetInnerHTML`, `v-html`). Validate redirect targets (no open redirects).
- Error responses never include stack traces, SQL, or internal details.

## Files
- Validate uploads by size, extension, and content type. Store them under random names, outside the container filesystem (volume or object storage). Never serve uploads as executable content or HTML.

## Dependencies
- Commit `pnpm-lock.yaml`; install with `pnpm install --frozen-lockfile` in CI and Docker.
- Dependency install scripts stay blocked unless approved one by one in `allowBuilds` (see `coding-standards.md`). Never set `dangerouslyAllowAllBuilds`.
- Run `pnpm audit --prod` in CI. Fix or document high and critical findings before a release.
