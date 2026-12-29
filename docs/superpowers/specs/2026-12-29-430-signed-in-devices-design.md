# Where you're signed in: design

> Approved by the dev on 2026-12-29 from the same prototype as `2026-12-29-429-account-settings-design.md`, which it follows as step 2. Plan: `plans/2026-12-29-430-signed-in-devices.md`.

## Intent
A person can see which devices their account is signed in on, and sign out one they lost or don't recognize.

## Design
- Store a short label made at sign-in ("Chrome on Windows"), never the raw browser string or an IP address, to keep personal data to a minimum (RA 10173). Sessions from before the change show "Unknown device".
- List: label, last active, This device, Sign out per device, and Sign out other devices. Only the person's own, still valid sessions.
- Each sign-out of another device is audited.
- The current device has no Sign out in the list; the account menu covers it.
- Drivers don't get the list: their pages don't have the settings window.

## Approaches
- **Short label on the session row (chosen).** One nullable column and no new package.
- **Store the raw browser string.** More detail, but more personal data to protect and delete.
- **Only a "Sign out other devices" button.** No database change, but the person can't see what they are signing out.

## Docs impact
PRD US-02 add AC-02.5 (see and sign out own devices) · Data model: `sessions.device_label` · API: `GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `POST /auth/sessions/revoke-others` · Tech design §auth · Test plan: TC-02.5.
