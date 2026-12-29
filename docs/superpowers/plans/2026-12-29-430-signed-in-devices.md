# Signed-in Devices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person see where their account is signed in and sign out other devices.

**Architecture:** Sign-in turns the browser's `User-Agent` into a short label stored on the session row. Three endpoints on `AuthController` list and revoke the caller's own sessions through `SessionsService`. The Account section of the settings window shows them.

**Tech Stack:** NestJS 12, Prisma 7, PostgreSQL, Supertest; Next.js, TanStack Query. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-29-430-signed-in-devices-design.md`. **Needs:** `plans/2026-12-29-429-account-settings.md` merged.

## Global Constraints

- Creating and running the migration needs the dev's OK first.
- Store only the label. Never store or log the raw `User-Agent` or an IP address.
- A session belonging to someone else, or no longer valid, answers 404.
- Valid means: `revokedAt` null, `expiresAt` in the future, and `idleExpiresAt` null or in the future.
- State-changing requests keep the CSRF check. All three endpoints are for any signed-in user.
- Before each commit: typecheck, lint, and unit tests in each app changed.

## Review Focus

- A missing, empty, or 10,000-character `User-Agent` must not stop a sign-in; it gives "Unknown device" (Task 1).
- Edge, Opera, and Samsung Internet also contain "Chrome", and Chrome contains "Safari": each gets its own name (Task 1).
- Two tabs signing out the same device: the second gets 404 and the list refreshes, with no error page (Task 3).
- An idle-expired session is not listed as active (Task 2).
- Signing out other devices never ends the current session (Task 2).

---

### Task 1: Label the session's device

**Files:**
- Create: `backend/src/auth/device-label.ts`, `backend/src/auth/device-label.spec.ts`, a migration `add_session_device_label`
- Modify: `backend/prisma/schema.prisma`, `backend/src/auth/sessions.service.ts`, `auth.service.ts`, `auth.controller.ts`
- Test: `backend/test/auth.e2e-spec.ts`

**Interfaces:**
- Produces: `deviceLabel(userAgent: string | undefined): string | null`; `Session.deviceLabel String? @map("device_label") @db.VarChar(60)`; `SessionsService.issue(tx, user, device: string | null)`; `AuthService.login(input, device)` and `changePassword(session, input, device)`

- [ ] **Step 0: Run `sync-docs` in plan mode** with the Docs impact at the end of this plan.
- [ ] **Step 1: Write failing unit tests** with real strings for: Chrome on Windows, Edge on Windows, Firefox on Windows, Safari on macOS, Safari on iPhone, Chrome on iPhone (`CriOS`), Chrome on Android, Samsung Internet on Android, Opera on Windows. `undefined`, `''`, `'curl/8.0'`, and `'x'.repeat(10_000)` give `null`.
- [ ] **Step 2: Run** `pnpm exec vitest run src/auth/device-label.spec.ts`; expect FAIL.
- [ ] **Step 3: Implement** with an ordered list of `[token, name]` pairs for browsers (Edge, Opera, Samsung Internet, Firefox, Chrome, Safari) and one for systems (iPhone, iPad, Android, Windows, macOS, Linux). Both must match, otherwise `null`. Rerun; expect PASS.
- [ ] **Step 4: Ask the dev, then add the nullable column and its migration.**
- [ ] **Step 5: Write failing API tests:** a login with a Chrome on Windows header stores `'Chrome on Windows'`; without one it stores `null` and still returns 200; a password change labels the new session too.
- [ ] **Step 6: Pass the label** from `@Headers('user-agent')` in both controller methods. Run `pnpm run test:e2e`; expect PASS.
- [ ] **Step 7: Commit** `feat(backend): label sessions with their device`

### Task 2: List and revoke own sessions

**Files:**
- Modify: `backend/src/auth/sessions.service.ts`, `auth.service.ts`, `auth.controller.ts`, `docs/api/openapi.yaml`, `docs/api/api-spec.md`
- Test: `backend/test/auth.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `GET /auth/sessions` → `{ data: SessionView[] }`, `interface SessionView { id: string; device: string | null; signedInAt: string; lastSeenAt: string; isCurrent: boolean }`, current first, then newest `lastSeenAt`, with `Cache-Control: no-store`
  - `DELETE /auth/sessions/{id}` → 204, 404 `NOT_FOUND`, or 422 `CURRENT_SESSION` for the caller's own current session (Sign out covers that)
  - `POST /auth/sessions/revoke-others` → 204, also when there are none

- [ ] **Step 1: Write failing API tests**
  - Lists only the caller's valid sessions: seed one each that is current, another valid, revoked, expired, idle-expired, and another user's; expect the first two in order.
  - The response has exactly the five fields, with no token or CSRF value.
  - `DELETE` ends the other session: its cookie then gets 401 from `/auth/me`, and an audit row `user.session_revoked` names the actor.
  - `DELETE` answers 404 for another user's session, a revoked one, and an unknown id, 400 for a malformed id, and 422 for the current session, which stays valid.
  - `revoke-others` ends the rest and keeps the current one; one audit row `user.other_sessions_revoked` holds the count; no row when the count is 0.
  - All three answer 401 without a session; the two changes answer 403 without `X-CSRF-Token`.
- [ ] **Step 2: Run them; expect FAIL.**
- [ ] **Step 3: Implement.** Revoke with a conditional `updateMany` filtered by id, user, and validity, inside `audit.runInTransaction`; a count of 0 is the 404. Validate the id with the shared `idSchema`.
- [ ] **Step 4: Rerun; expect PASS. Update the OpenAPI file and API spec. Commit** `feat(backend): list and sign out own sessions`

### Task 3: Where you're signed in

**Files:**
- Create: `frontend/src/features/account-settings/signed-in-devices.tsx`, `api.ts`
- Modify: `account-section.tsx`, `settings-search.ts`, `frontend/e2e/account-settings.spec.ts`, docs from the spec's step 2 Docs impact
- Test: `frontend/src/features/account-settings/signed-in-devices.test.tsx`

**Interfaces:**
- Consumes: `SessionView` and the three endpoints from Task 2
- Produces: `sessionKeys.all`, `SignedInDevices({ csrfToken }: { csrfToken: string })`

- [ ] **Step 1: Write failing tests**
  - Shows "Chrome on Windows" with "This device" and no Sign out; another shows "Last active 28 Dec 2026, …" through `formatManilaDateTime`; `null` shows "Unknown device".
  - Skeleton rows while loading; a failed load shows an inline message with Retry and leaves the profile form usable.
  - Sign out calls `DELETE`, refreshes the list, toasts "Device signed out.", and moves focus to the group heading.
  - A 404 refreshes the list without an error toast.
  - "Sign out other devices" shows only when there is another device.
- [ ] **Step 2: Run them; expect FAIL.**
- [ ] **Step 3: Implement.** Fetch only while the window is open. Phone icon for iPhone, iPad, and Android labels, monitor otherwise. Description: "If you don't recognize a device, sign it out and change your password."
- [ ] **Step 4: Rerun; expect PASS.**
- [ ] **Step 5: E2E:** sign in with a second browser context, sign it out from settings, and its next page goes to `/login`. Use a separate test account, because the other specs share a session.
- [ ] **Step 6: Full checks in both apps, `sync-docs` in check mode, then commit** `feat(frontend): show where you're signed in`

## Docs impact
PRD: add AC-02.5 · Data model: `sessions.device_label` · API: three endpoints · Tech design: sessions · Test plan: add TC-02.5 · Deploy note: one additive migration; existing sessions show "Unknown device" until the next sign-in.
