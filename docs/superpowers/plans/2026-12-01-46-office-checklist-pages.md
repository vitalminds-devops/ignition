# #46 T-4.5 Office checklist pages and job order from checklist: plan

## Goal
Office roles review and correct trip checklists, and turn a flagged one into a job order (US-29, US-30, UI flows `/checklists*`, flow 7):
- `/checklists` list with issue and overdue badges and filters
- `/checklists/{id}` detail: inspection grid, photo viewer, Edit and Complete for office roles, "Create job order"
- `/job-orders/new?fromChecklist=` prefill and link
- the vehicle profile Trips tab

## Decisions (what the docs leave open)
- **Backend: job order from a checklist (AC-29.2):**
  - `POST /job-orders` accepts `sourceChecklistId`, which today returns 422 "not available yet".
  - The checklist must exist and be readable by the caller: 400 on the field otherwise.
  - It must be for the same vehicle as the job order: 400 on `vehicleId` otherwise.
  - Being flagged isn't required; the button only shows on flagged ones.
  - The job order starts as a Draft, as any new one does. The checklist's `jobOrderIds` then lists it.
  - `PATCH` can't change the link.
- **Migration (needs approval):** the foreign key `job_orders.source_checklist_id → checklists(id)` (Restrict), which data-model says this task adds. The Prisma relation goes on both models. Existing values are all null, since the API refused them, so no data changes.
- **Prefill on `/job-orders/new?fromChecklist={id}`:**
  - Vehicle, driver, and odometer (the out reading if the trip ended, otherwise the in reading) from the checklist.
  - The service type stays at the form's default (Repair).
  - The complaint lists the flagged items, e.g. "From trip checklist 24 Nov 2026: Brakes: Bad; Tires: For repair".
  - The officer can edit everything before saving. The form shows "Linked to trip checklist" with a link back.
- **Office list (`/checklists`):**
  - A DataTable like the fuel list: Started, Plate, Driver, Route, Status (Open, Overdue, Completed), Issues badge, Distance.
  - Filters in the URL: vehicle, driver, status, has issues, overdue, and date range. Paging and sorting by Started.
  - Rows link to the detail.
- **Office detail (`/checklists/{id}`):**
  - Trip facts, the 11-item inspection grid (Bad and For repair highlighted), tools, remarks, and comments.
  - Odometer in and out photo thumbnails (`GET /files/{id}/thumbnail`) that open the full image in a Dialog.
  - Distance, and who filed it.
  - Actions follow `allowedActions` and permissions:
    - **Edit** (an `lg` Dialog with every §4.11 field on one scrolling page, reusing the trip form's sections; office forms are Dialogs per the design notes).
    - **Complete for the driver** (a Dialog reusing the End trip fields).
    - **Create job order** (flagged checklists, when the user can create job orders).
- **Reuse:**
  - `features/trips` gains a one-page mode of `TripForm` for the office Dialog. The phone step mode is unchanged.
  - `EndTripForm` gets an `onDone` callback, so the Dialog closes instead of navigating to `/m`.
  - The office edit can correct a Completed checklist's odometer out (with a new photo), which the API allows; the driver form never shows it.
- **Vehicle profile Trips tab:** `GET /checklists?vehicleId=` as a compact table with the same badges, for roles that can read checklists, on Company vehicles only (BR-07a).
- **Job order detail:** shows "From trip checklist" linking to the checklist when `sourceChecklistId` is set.

## Files
- Backend:
  - `prisma/schema.prisma` and the migration `{ts}_link_job_orders_to_checklists`
  - `src/job-orders/job-orders.service.ts` (link check)
  - `src/checklists/checklists.service.ts` (`jobOrderIds` through the relation)
  - `test/job-orders.e2e-spec.ts` (TC-29.2)
- Frontend:
  - `src/features/checklists/`: `checklists-list.tsx`, `checklist-detail.tsx`, `inspection-grid.tsx`, `odometer-photos.tsx`, `checklist-dialogs.tsx`, `complaint.ts` (with a unit test)
  - `src/features/trips/trip-form.tsx`: the one-page mode
  - `src/features/trips/end-trip-form.tsx`: `onDone`
  - `src/features/job-orders/job-order-form.tsx`: prefill from `fromChecklist`, with a component test
  - `src/features/job-orders/job-order-detail.tsx`: the source link
  - `src/features/vehicles/vehicle-profile.tsx` and a new `vehicle-trips-tab.tsx`
  - pages `(office)/checklists/page.tsx` and `(office)/checklists/[checklistId]/page.tsx`

## Tests
- API (TC-29.2):
  - A job order created with `sourceChecklistId` is a Draft, carries the link, and appears in the checklist's `jobOrderIds`.
  - Another vehicle's checklist → 400.
  - An unknown checklist → 400.
- Component:
  - The job order form prefill from `fromChecklist`: vehicle, driver, odometer, complaint, and `sourceChecklistId` in the POST.
  - The complaint builder.
  - The inspection grid's labels.
  - The list's badges and filters.
- Screenshots (test data): the list, the detail with a flagged item, the prefilled job order form, and the vehicle Trips tab, on desktop and on a phone width.
- No new Playwright journey; the build plan asks for TC-29.2 as API and component tests. Existing journeys (J3 job orders) still pass.

## Risks
- The trip form's one-page mode touches the driver form. Its existing component tests and J2 cover the step mode.
- Photo thumbnails load through the API's file route with the session cookie, same origin in deployed environments. Locally they need the API proxy, as other file views do.

## Docs impact
- API (`openapi.yaml`, `api-spec.md`): `POST /job-orders` notes. `sourceChecklistId` links the job order to a readable checklist for the same vehicle (400 otherwise), and the "Until the checklist-to-job-order task ships" sentence is removed.
- Data model: the `sourceChecklistId` row says the foreign key exists.
- UI flows: `/checklists/{id}`: Edit and Complete are Dialogs. `/job-orders/new`: the prefilled complaint format and the link note. Job order detail: the source link.
- Change note: `docs/changes/46-office-checklist-pages.md`.
