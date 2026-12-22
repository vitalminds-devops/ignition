# Audit Log and Trip Date and Time Controls Implementation Plan

Use the existing shadcn Calendar and Select components for the native controls identified in the date and time audit. Keep Audit Log filters as Manila calendar dates and keep trip start times precise to the minute.

## Audit Log date range

- [x] Add a regression test that picks historical dates in the From and To calendars, verifies that the opposite bound disables unavailable dates, and checks the request query after clearing one date.
- [x] Replace both date inputs with the shared `DatePicker` in `frontend/src/features/audit/audit-log.tsx`. Reuse its month and year dropdowns, retain the existing filter debounce and reset behavior, and offer a Clear date action inside each calendar.

## Trip start date and time

- [x] Add a regression test to `frontend/src/features/trips/trip-form.test.tsx` that changes the date, hour, and minute in a trip correction and verifies the UTC timestamp sent to the API.
- [x] Replace the shared field in `frontend/src/features/trips/trip-form.tsx` with the `DatePicker` and shadcn Selects for hour and minute. Show AM and PM in the hour options, provide every minute, and label the group with its Manila timezone. Use the existing `startedAt` form value and conversion for new trips, corrections, and offline drafts. Keep the React Hook Form focus target on the date trigger.

## Verification

- [x] Run the frontend unit suite, type check, and lint for the changed files. Scan the frontend for native date and time input types.
- [x] Exercise the rendered controls at desktop and phone widths. Check that the calendar and Select menus can be opened and used from a dialog.
