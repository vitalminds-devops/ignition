# #56 Cross-browser and mobile performance checks

- Test plan §5 covers J1–J9 on Chromium, Firefox, and WebKit in the full built-app run.
- Test plan §6 defines the automated Pixel 7 measurement for NFR-02 and covers its checklist interaction and saved photo budgets.
- Tech design and UI flows record the 400,000-byte client-side budget for odometer and car-wash photos.
- Private document links use the API attachment header to start downloads across browsers.
- Firefox accessibility scans use ARIA attributes to work around the crash in Playwright's pinned Firefox build while preserving all axe rules.
