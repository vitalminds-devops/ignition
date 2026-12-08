# #197 Installable driver app

- UI flows: Driver `/m` Home adds the iOS Add to Home Screen card (US-41); added the Offline page (`/offline.html`)
- Tech design §12: the service worker caches the driver's own `/m` page shells, deleted on sign out
- Test plan: added AC-41.1 to AC-41.4 to the coverage matrix; added F15 with TC-41.1 to TC-41.4; added journey J10 (`e2e/driver-install.spec.ts`)
- Test plan §5: J10 counted in the sign-in budget (at most 13 per run); its offline steps need a built app on Chromium
- Test plan §5: the full run covers J1–J10; J10 runs on Pixel 7 and iPhone 14, with its offline steps on Chromium only
