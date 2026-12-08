# 0010. Offline driver app: manifest, hand-written service worker, and an IndexedDB outbox

- **Status:** Accepted
- **Date:** 2026-12-08

## Context
CR 2026-12-08 brings offline mode for drivers into the first release (PRD v1.0, F15). Drivers install Ignition on their phones and file trips and car washes where signal is weak. Before this change, the app wasn't installable: `frontend/public/site.webmanifest` wasn't linked and named icons that don't exist, and there was no service worker. Driver pages must work on Chrome for Android 10+ and Safari for iOS 16+ (NFR-09). Odometer and wash photos are already resized on the phone (NFR-02), and the create routes already accept `Idempotency-Key`.

## Decision
- **Install:** Next.js `app/manifest.ts` (name, icons from `public/icon-192.png` and `icon-512.png`, `start_url` `/m`, `display: standalone`) replaces `site.webmanifest`. On iOS, the driver pages show Add to Home Screen steps.
- **Service worker:** a hand-written `public/sw.js`, registered from the driver layout. It caches the app shell and static assets so `/m` opens without signal. It never caches API responses or files. A new deploy changes its cache version, and the new worker takes over on the next online open.
- **Client-side context:** the `/m` forms load their trip context on the client and keep the last copy in IndexedDB, instead of relying on Server Components, so they render offline. Office pages are unchanged.
- **Outbox:** built-in IndexedDB holds queued entries with photo Blobs, tagged with the user id. One module owns it. Entries are sent first in, first out, when the app is open and online (the `online` event, the app opening, or Send now). Background Sync isn't used, because iOS doesn't support it.
- **Replay:** each entry sends its photos through `POST /files` and then the record, with a stable `Idempotency-Key`, `capturedAt`, and `confirmWarnings` (the driver confirmed on the phone). An end trip queued after an offline start refers to the start's local id until the start gets its server id.
- **API:** checklist create, end trip, and car wash create accept an optional `capturedAt` (not in the future, at most 7 days old; BR-39). Idempotency keys replay for 8 days instead of 24 hours, so a late retry never duplicates an entry.

## Consequences
- No new packages. The service worker and outbox are our own code and need unit tests and Playwright offline journeys (`context.setOffline`).
- Rule failures at send time move entries to Needs attention for the driver to fix or discard (AC-43.1). The server still enforces every rule (BR-37).
- Waiting entries live only on the phone. Clearing browser data loses them, and Safari may clear storage for sites not added to the home screen. `navigator.storage.persist()` and the install prompt reduce this.
- The `idempotency_keys` table holds about 8 days of keys instead of 1. At this scale (NFR-13) that's small.
- The CSP needs `worker-src 'self'`, and `sw.js` must be served with `Cache-Control: no-cache`.

## Alternatives considered
- **Serwist (`@serwist/next`):** generated precaching with Workbox strategies. More than one shell cache needs, and it adds build tooling.
- **`idb` package:** a nicer promise API over IndexedDB, but one more dependency for a single module.
- **Background Sync API:** sends with the app closed on Android only. iOS and Firefox don't support it, so the in-app send is needed anyway.
- **Server time on arrival:** no API change, but trips filed offline would show the wrong start time and break the Overdue rule.
