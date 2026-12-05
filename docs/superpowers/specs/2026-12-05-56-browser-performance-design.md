# Cross-browser and mobile performance checks

Issue #56 extends built-app Playwright coverage to J1–J9 on Chromium, Firefox, and WebKit. Keep the standard PR device set. Use a phone-sized viewport in Firefox for the two driver journeys and keep Pixel 7 and iPhone 14 coverage.

Give each full-run browser its own apps and database. J1 changes the seeded Admin password, and the other journeys share seeded roles and state within a run. Separate jobs exercise the existing seed and application settings independently.

Use the existing trip journey on a dedicated Pixel 7 project. After sign-in, apply Fast 3G and 4× CPU slowdown, then measure navigation to `/m/trips/new` through a successful Origin selection. Upload a large synthetic odometer photo through the form. Verify a successful JPEG upload of at most 400,000 bytes and decode the saved original to verify its longest side is at most 1600 px.
