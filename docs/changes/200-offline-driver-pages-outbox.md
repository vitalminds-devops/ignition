# #200 Offline driver pages and Outbox

- UI flows: sitemap adds `/m/trips/end` (`?id=` or `?start=`; `/m/trips/{id}/end` redirects) and `/m/outbox`; driver home shows Outbox counts and an outbox-aware trip button; added the Outbox page and the offline forms sections; trip detail links to the new end trip page; driver sign-out warns with the count of entries on the phone
- Tech design: §7 offline flow: the forms' context copy in its own IndexedDB database `ignition-context`, cleared on sign out; the service worker pre-caches the offline form pages and their static files; edit and resend uses a new Idempotency-Key and re-uploads photos
- Test plan: added AC-42.1, AC-42.6, AC-43.2, AC-43.4 coverage rows; AC-43.1 also covered by TC-43.1b and J11; added TC-42.1, TC-42.6, TC-43.1b, TC-43.2, TC-43.4 and journey J11 (`e2e/driver-offline.spec.ts`); the full run now covers J1–J11
- Test plan: the "141 acceptance criteria, 141 covered" count is not updated here; recount at release
