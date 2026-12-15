# #45 T-4.4 Driver home and trip pages: plan

## Goal
The driver's phone pages for US-27 and US-28 (UI flows `/m`, `/m/trips*`, §4.11, flow 6):
- `/m` Home
- `/m/trips` list
- `/m/trips/new`, the six-step form
- `/m/trips/{id}`: view, edit while Open, end trip

They're mobile-first, with 44 px targets and a sticky action bar. A failed save keeps the values, and a retry reuses the same Idempotency-Key (NFR-02, NFR-11).

## Decisions (what the docs leave open)
- **Routes:** `m/[[...section]]` (an optional catch-all) would clash with a real `m/page.tsx`. It becomes `m/[...section]` and keeps only the `wash` and `vehicle` placeholders until T-4.7. `m/page.tsx`, `m/trips/page.tsx`, `m/trips/new/page.tsx`, and `m/trips/[checklistId]/page.tsx` are thin server pages, like the office ones, rendering client feature components.
- **Home:**
  - `GET /checklists/new-context` gives the assigned vehicle and the open trip.
  - `GET /vehicles/{assignedVehicleId}` gives the plate, model, and registration and insurance badges (AC-06.4). This works since T-4.1 switched on the Driver's read rule for their assigned vehicle.
  - `GET /checklists?pageSize=5` gives the recent trips.
  - One full-width button: **Start trip**, or **End trip** with an "Overdue" badge (`isOverdue`).
  - With no assigned vehicle: "No vehicle assigned. You can still start a trip with an available vehicle."
- **ToggleGroup:** the UI flows name it, but `components/ui` doesn't have it. `radix-ui` (already installed) includes the primitive, so `components/ui/toggle-group.tsx` is written by hand in the shadcn pattern: no package, no generator.
- **Inspection item:**
  - A labeled group (`aria-labelledby` = the item name), with each pill labeled "Brakes: Good" and so on, 48 px tall with a visible border.
  - No default; the step shows "x of 11 answered" with a Progress bar.
- **Six-step form (one React Hook Form, Zod per step):**
  - Continue validates only the current step's fields.
  - Step 1: the vehicle, locked or picked from `availableVehicles`; date and time (default now); origin and destination (SITE_AREA lookups).
  - Step 2: the odometer `DecimalInput` with "Last: 48,231.5 km" as a hint, and `CameraField` (ODOMETER_PHOTO, resized on the phone).
  - Step 3: the inspection.
  - Step 4: tools (up to 20 rows, add and remove).
  - Step 5: remarks and comments.
  - Step 6: a review, with "Maintenance will be notified" when any item is Bad or For repair.
- **Submitting:**
  - The form posts with one Idempotency-Key for its whole life.
  - A network error keeps every value and shows **Retry**, which reuses the key.
  - `ODOMETER_BELOW_PREVIOUS` goes back to step 2 with the error on the field.
  - `CHECKLIST_OPEN_EXISTS` shows an Alert linking to `/m/trips/{openChecklistId}`. New-context also shows that link up front, so the driver sees it before starting.
- **Trip detail:**
  - A read-only summary: plate, times, sites, odometer in and out, distance, the 11 items with Bad and For repair highlighted, tools, and remarks.
  - An Open trip whose `allowedActions` include `update` gets **End trip** and **Edit**.
  - End trip: odometer out and photo, with the distance shown live (out − in). `TRIP_DISTANCE_HIGH` uses the existing `useWarningConfirmation` dialog, and `ODOMETER_OUT_BELOW_IN` shows on the field.
  - Edit reuses the step form prefilled and sends `PATCH` with only the changed fields. A changed odometer in requires a new photo in the form (mirroring `PHOTO_REQUIRED_FOR_READING`).
- **Trips list:** cards (date, plate, Open, Overdue, or Completed, distance), newest first, with "Load more".

## Files
- `src/components/ui/toggle-group.tsx` (new, shadcn pattern on `radix-ui`).
- `src/features/trips/`:
  - `api.ts`: types, query keys, fetchers
  - `schemas.ts`: per-step Zod
  - `inspection-field.tsx`
  - `trip-form.tsx`: the steps, sticky bar, submit and retry
  - `end-trip-form.tsx`
  - `driver-home.tsx`, `trip-list.tsx`, `trip-detail.tsx`
- `src/app/(authenticated)/m/...`: the four pages; the catch-all becomes `[...section]`.
- `src/features/auth/session.ts`: nothing new expected; `driverId` and `assignedVehicleId` arrived in T-4.1.
- `frontend/e2e/driver-trip.spec.ts` (J2) and `playwright.config.ts`:
  - J2 runs only on the `pixel-7` and `iphone-14` projects, and only when seed credentials are set, as with the other seeded journeys.
  - It sets up its own data through the API as `users.admin.test`: a driver, a Company vehicle, an assignment, and a Driver login.
  - The driver then signs in on the phone, changes the password, starts a trip (photo, one item For repair, a tool, remarks), sees End trip on Home, ends the trip, and sees the distance. axe runs on each step.
  - No CI workflow change: it already installs chromium and webkit.

## Tests
- Component (Vitest + Testing Library):
  - `inspection-field.test.tsx`: the group label, the pill names ("Brakes: Good"), the pressed state, and the "x of 11 answered" count. This is the build-plan's required test.
  - `trip-form.test.tsx`: Continue blocks on missing step fields; a network failure keeps values and Retry sends the same key; `ODOMETER_BELOW_PREVIOUS` returns to step 2; `CHECKLIST_OPEN_EXISTS` shows the link.
  - `end-trip-form.test.tsx`: the live distance, and the `TRIP_DISTANCE_HIGH` confirmation.
  - `driver-home.test.tsx`: Start trip versus End trip with Overdue, and the empty state.
- E2E: J2 on Pixel 7 and iPhone 14 with axe.
- Screenshots (test data): Home, a form step, the review, and the trip detail on Pixel 7 and iPhone 14 widths. These pages are phone-only, so desktop isn't needed.

## Risks
- J2 runs twice in parallel (two phone projects). Each run creates its own driver and vehicle, so they don't share an open checklist.
- iPhone 14 runs on WebKit. File input and camera capture are tested with `setInputFiles`, as the test plan says.
- Login rate limit: `users.admin.test` signs in three times per CI run (J9 plus J2 on each phone). That's under the limit of five per 15 minutes.

## Docs impact
- UI flows: `/m/trips*`: Edit reuses the step form, a changed odometer in needs a new photo, and the trips list is cards with "Load more".
- Test plan: J2 sets up its data through the API as `users.admin.test`.
- Change note: `docs/changes/45-driver-trip-pages.md`.
- PRD, API, data model: none.
