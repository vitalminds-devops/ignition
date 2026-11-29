# #23 Vehicle profile, compliance tab, and board

- UI flows: which profile tabs ship in M1, the ComplianceBadge texts and tones, and the first-period sections on the vehicle form are in place.
- Test plan: J5 starts from the Compliance board until the dashboard (T-5.2) exists.
- CI: the Playwright workflow seeds `fleet.test` (Fleet Officer) for J5; `playwright.config.ts` runs J5 only on desktop Chromium with seed credentials.
