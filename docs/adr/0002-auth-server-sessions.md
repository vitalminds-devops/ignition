# 0002. Authentication: server-side sessions in an HttpOnly cookie

- **Status:** Accepted
- **Date:** 2026-11-24

## Context
Users sign in with username and password (PRD F1). Deactivation and role or permission changes must apply on the user's next action (AC-01.4). Drivers use phones and shouldn't be signed out during the day. One API container, under 100 users. Tokens must never be kept in `localStorage` (`security.md`).

## Decision
- Passwords are hashed with argon2id.
- On sign-in, the API generates a random 32-byte token (Node `crypto`), stores its SHA-256 hash in a `sessions` table with user id, CSRF token, created, last seen, and expiry, and sets the raw token in the `ignition_session` cookie: HttpOnly, Secure, SameSite=Lax, Path=/.
- Every request looks up the session and reloads the user. Expired, revoked, or inactive results return 401.
- Lifetimes:
  - Office roles: 12 hours idle, 7 days at most.
  - Drivers: 7 days from sign-in, with no idle timeout.
- Deactivation, password change, and password reset revoke all of that user's sessions.
- CSRF: a per-session token from `GET /auth/me`, sent as `X-CSRF-Token` on state-changing requests. Sign-in also checks the `Origin` header.
- Sign-in is rate-limited with `@nestjs/throttler`.

## Consequences
- Instant revocation and immediate role changes, with no token refresh logic in the frontend.
- One indexed database lookup per request. Negligible at this scale.
- The web and API share one origin behind Caddy, so the cookie is first-party.
- Sessions live in PostgreSQL, so a second API container would still work.

## Alternatives considered
- **JWT access token + rotating refresh token in cookies:** stateless, but deactivation takes effect only at refresh unless the user is reloaded on each request anyway, and it adds rotation and reuse-detection logic.
- **Company SSO (Google or Microsoft):** drivers don't all have company accounts.
