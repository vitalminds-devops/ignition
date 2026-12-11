# #43 T-4.2 Checklists API: new trip context, create, list: plan

## Goal
Drivers, and office staff filing for them, can start a trip checklist. Covers:
- `GET /checklists/new-context`, `POST /checklists`, `GET /checklists`, and `GET /checklists/{id}` (US-27, AC-30.2, BR-26 to BR-28).
- One Open checklist per vehicle (BR-27).
- The odometer in can't go below the last reading (AC-27.4).
- Odometer photos are readable only by the checklist's driver and office roles (BR-28).
- Checklist readings feed `getLatestOdometer`.

T-4.3 adds complete, PATCH, and the `hasIssues` and `overdue` list filters.

## Decisions (what the docs leave open)
- **Response shape:** responses carry every documented field now, so T-4.3 doesn't change the contract:
  - `hasIssues` is computed on create (any item BAD or FOR_REPAIR, AC-29.1) because the stored column must be right.
  - `isOverdue` means OPEN and started more than 24 h ago.
  - `allowedActions` holds `update` when the caller's ability allows it.
  - `jobOrderIds` comes from `job_orders.source_checklist_id`.
- **driverId:**
  - A Driver always files for themselves; a sent `driverId` is ignored, per the openapi description.
  - Office roles must send it: 400 when missing, 422 `INACTIVE_REFERENCE` for an inactive driver.
  - A Driver user without a link can't reach this. T-4.1 guarantees the link, and the ability has no rule without one.
- **Vehicle allowed for the driver (VEHICLE_NOT_ALLOWED_FOR_DRIVER):** the same rule applies whoever files.
  - A driver with a current assignment may file only for that vehicle.
  - Otherwise the vehicle must be a Company vehicle that isn't Disposed or Out of service and isn't Under repair or Under maintenance. Only work-in-progress job orders (Approved, In progress, On hold) count as "open" for AC-27.1a (decided 2026-12-01).
- **new-context:**
  - Driver: `assignedVehicle` (empty list) or `availableVehicles`.
  - Office roles: `assignedVehicle` null and every eligible vehicle.
  - `openChecklist` is the caller's own Open checklist (Drivers) or null (office roles).
  - `lastOdometerOut` per vehicle is the highest reading on its checklists. AC-27.4 compares against it (decided 2026-12-01); fuel and job order readings don't block a trip.
- **Create transaction:**
  - Lock the vehicle row first. Then check the open checklist, the odometer, and the photo (`lockForAttachment` with ODOMETER_PHOTO), and insert the checklist and its tools.
  - The partial unique index is the backstop for TC-BR-27: a P2002 maps to `CHECKLIST_OPEN_EXISTS`, with the open checklist's id in `details`.
  - `@Idempotent()` sits below `@Audit('checklist.created')`, as in fuel.
- **Photo access:** an `ODOMETER_PHOTO` file owner is registered with the files resolver. Reading the photo needs `read Checklist` on a checklist that references it (as odometer in or out), so the driver's ownership rule applies.
- **List filters:** `vehicleId`, `driverId`, `status`, `from` and `to` (on startedAt), and `sort` `startedAt:asc|desc`. Drivers are scoped by `accessibleBy`.

## Files
- **Migration (needs approval):** `prisma/schema.prisma` adds `Checklist`, `ChecklistTool`, and the `ChecklistStatus` and `InspectionResult` enums from data-model §Checklist. `migrations/{ts}_add_checklists` adds:
  - the partial unique index `(vehicle_id) WHERE status = 'OPEN'`
  - the completion CHECK, the out-photo CHECK, and `odometer_in >= 0`
  - `quantity > 0` on tools
- `src/checklists/`:
  - `checklists.module.ts`, `checklists.controller.ts`, `checklists.schemas.ts`, `checklists.service.ts`
  - `checklist-view.ts`: the select and view mapping
  - `odometer-photo.resolver.ts`
  - registered in `app.module.ts`
- `src/authz/casl-prisma.ts`: drop the hand-written `Checklist` placeholder type, now that the Prisma model exists.
- `src/vehicles/vehicles.service.ts`:
  - `getLatestOdometer` also takes the checklist max (odometer in and out).
  - Checklists ask `VehiclesService` for the eligible-vehicle filter, so vehicles' rules stay in one place.
- `test/checklists.e2e-spec.ts`; `test/factories/checklist.factory.ts`.
- Unit: `checklist-view.spec.ts` (hasIssues, isOverdue). The Driver ownership rule (TC-30.2 unit) is already in `ability.factory.spec.ts`.

## Risks
- `getLatestOdometer` is shared with fuel and job orders. Adding checklist readings can raise the fuel and job order warnings for vehicles with trips. That's intended (tech design §Odometer), but existing tests may need data that accounts for it.
- The ODOMETER_PHOTO owner will also cover T-4.3's out photo. The resolver checks both columns now.
- The partial-index race: covered by the parallel-create test.

## Tests (TDD, API)
- TC-27.1: a Driver with an assignment gets `assignedVehicle`, and filing for another vehicle → `VEHICLE_NOT_ALLOWED_FOR_DRIVER`.
- TC-27.1a: without an assignment, the eligible list excludes Disposed, Out of service, Under repair, and Personal vehicles.
- TC-27.2:
  - 201 with all fields, tools, and `hasIssues`.
  - Validation: 11 items, at most 20 tools, remarks required.
  - Wrong photo category or a reused photo → `FILE_CATEGORY_MISMATCH`.
- TC-27.3: `CHECKLIST_OPEN_EXISTS` with the open checklist's id; new-context shows `openChecklist`.
- TC-27.4: `ODOMETER_BELOW_PREVIOUS` with the last reading in the message.
- TC-30.2: a Driver's list and GET show only their own; another driver's checklist is 404 and its photo 403/404.
- TC-BR-27: two parallel creates → one 201, one 422.
- TC-IDEM-01: a repeated Idempotency-Key replays and creates one row.
- Access: 401; Fleet Officer and Viewer can read but get 403 on create; the office create path requires `driverId`.
- `getLatestOdometer` includes checklist readings.

## Docs impact
- API (`openapi.yaml`, `api-spec.md`):
  - `POST /checklists` notes: office roles must send `driverId`; `CHECKLIST_OPEN_EXISTS` details carry the open checklist's id.
  - new-context: what `openChecklist` and `lastOdometerOut` mean.
  - The list's `hasIssues` and `overdue` filters stay documented and land in T-4.3.
- Data model: none.
- Tech design: none (§Odometer already lists checklists).
- Test plan: none.
- Change note: `docs/changes/43-checklists-api.md`.
