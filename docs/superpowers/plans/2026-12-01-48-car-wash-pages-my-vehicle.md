# #48 Car wash pages and My vehicle

## Goal

Deliver T-4.7. Drivers can record a wash with a photo, browse their own wash records, and see their assigned vehicle's compliance and recent trips. Office staff can review washes, Admins and Maintenance Officers can create and edit them, and office readers can see them on Company vehicle profiles.

## Decisions

### Vehicle choices for a wash

UI flows §4.12 calls for a Company vehicle picker that defaults to the driver's assignment. The create API accepts any Company vehicle that is not Disposed. A driver's general vehicle list and detail access are scoped to their assignment. The checklist context applies different eligibility rules and returns alternatives only in particular trip states.

Add `GET /car-washes/vehicle-options` with `create CarWash` permission. It returns paginated, searchable references with only `id`, `plateNumber`, `brand`, and `model`. Use Company and non-Disposed eligibility, with a stable plate and ID order. Keep the lookup in `VehiclesService` and use the same eligibility rules as wash creation. Keep `Vehicle` read permission scoped to the driver's assignment. Use the session assignment and its readable vehicle record to preselect the driver's vehicle even when it falls outside the first page of choices. An unassigned driver can pick any eligible option.

### Driver screens

- `/m/wash` shows the signed-in driver's washes with the date, vehicle, location, photo thumbnail, and a New car wash action. Use API ownership filtering and show an empty state when there are no records.
- `/m/wash/new` uses the shared form fields and a sticky action bar. Use today's Manila date by default, reject future dates in the form, and enforce §4.12's location and notes limits. Use `CameraField` with `CAR_WASH_PHOTO` for JPG or PNG up to 5 MB. Upload the image through the existing private file flow. The API assigns the driver from the session. Keep values, the uploaded photo ID, and the same idempotency key available on retry. Return to the list after saving.
- `/m/vehicle` uses `GET /auth/me` for the assigned ID, `GET /vehicles/{id}` for vehicle details and compliance, and `GET /checklists?vehicleId={id}&pageSize=5` for the driver's own recent trips on that vehicle. Show the plate, brand, model, odometer, registration and insurance statuses with dates, and links to those trips. Show the no-assignment state without fetching vehicle details or trips.
- Replace the phone catch-all placeholders with explicit routes. Use the driver layout, safe-area spacing, 44 px targets, and the existing page states.

### Office screens

- `/car-washes` uses the shared DataTable with date, vehicle, driver, location, and photo thumbnail. Use URL-backed vehicle, driver, and date range filters, paging, and wash-date sorting. Filter options include vehicles and drivers in historical records, including disposed or inactive ones.
- `/car-washes/{id}` shows who recorded the wash, its details, and a thumbnail that opens the full private photo. All permitted office roles can read. Use CASL for the New and Edit actions.
- New and Edit open a Dialog with the shared form, using the same vehicle eligibility as the phone form, an active driver picker, and the current photo on edit. Preserve an unchanged historical vehicle or driver when the API permits it. Use the saved record to refresh list, detail, and vehicle views after mutation. Redirect `/car-washes/new` to the list.
- Add a Car washes tab for Company vehicles when the office user can read CarWash. Filter the list by vehicle ID and link to the office detail.

## Files

- Backend endpoint and query in `backend/src/car-washes/car-washes.controller.ts`, `car-washes.schemas.ts`, and `car-washes.service.ts`. Keep the vehicle lookup in `backend/src/vehicles/vehicles.service.ts`. Add API coverage in `backend/test/car-washes.e2e-spec.ts`.
- Frontend routes under `frontend/src/app/(authenticated)/m/wash/`, `m/vehicle/`, and `(office)/car-washes/`. Remove the obsolete driver catch-all placeholders.
- `frontend/src/features/car-washes/` for API types, form and schemas, phone list, office list and detail, and their tests. Reuse the existing date, picker, upload, table, and Dialog components.
- My vehicle view and component test alongside the driver home and trip features. Extend the office vehicle page and profile permissions with the Car washes tab.
- `frontend/e2e/driver-car-wash.spec.ts` and the `phoneJourneys` entry in `frontend/playwright.config.ts`.

## Risks

- The wash picker crosses the normal vehicle read scope by design. Select only the four option fields behind `create CarWash`. Verify that the driver's general vehicle endpoints still hide other vehicles and that Personal and Disposed vehicles never appear in the wash picker.
- Current assignments and eligibility can change while a form is open. Keep the selected value and other fields on a rejected save, and map the server's error back to the field.
- Field trips and washes share phone navigation and upload infrastructure. Run J2 as a regression check. Use HTTPS for the iPhone 14 profile and let pickers close before axe runs.

## Tests and review

- Add API tests first for vehicle-option eligibility, search, paging, authentication, create permission, and the exact response fields. Verify that an alternate vehicle is selectable while the same driver's general vehicle detail remains inaccessible.
- Add component tests for TC-06.4 with assigned and unassigned states, compliance and recent trips, and for the wash form's assigned vehicle default, date and photo rules, and retry behavior.
- Add J6 using the J2 API-seeding pattern and an Origin header. Seed an isolated driver, vehicles, assignment, and login as `users.admin.test`. In the browser, verify the assigned vehicle default, submit a wash with a fixture photo, and verify the saved record on Wash. Run with axe on Pixel 7 and iPhone 14 and use `test.slow()`.
- Run typecheck, lint, unit tests, and builds for both apps, the full backend API suite, and J2 and J6 on both phone profiles. Capture test-data screenshots of the driver screens, office list and detail, dialogs, and vehicle tab at representative widths.

## Docs impact

- `docs/api/api-spec.md` and `docs/api/openapi.yaml` document the vehicle-options endpoint, its permission, paging, and narrow response.
- `docs/ui-flows.md` names the picker data source and adds the vehicle-filtered recent trips required by AC-06.4 to My vehicle.
- `docs/test-plan.md` maps the vehicle-options API coverage to AC-31.1 and AC-32.1. Use the existing TC-06.4 and J6 for the driver screens.
- Record these in `docs/changes/48-car-wash-pages-my-vehicle.md`. No PRD, data-model, schema, package, deployment, or CI workflow changes are required.
