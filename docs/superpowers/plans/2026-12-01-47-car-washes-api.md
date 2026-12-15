# #47 T-4.6 Car washes API: plan

## Goal
Drivers record their own car washes with a photo, and officers record and review them for any vehicle and active driver (US-31, US-32, BR-30). Endpoints: `GET /car-washes`, `POST /car-washes`, `GET /car-washes/{id}`, `PATCH /car-washes/{id}`. No delete (TC-BR-16).

TC-BR-07a also has to pass across every company-only module, since car washes are the last of them.

## Decisions (what the docs leave open)
- **Driver:**
  - Drivers always record for themselves; a sent `driverId` is ignored on create and update (AC-31.1).
  - Office roles must name a driver: 400 when it's missing or unknown, 422 `DRIVER_INACTIVE` for an inactive one (the code the spec lists).
  - On PATCH, a changed driver must be active, but the current one may stay even if deactivated.
- **Vehicle:** any Company vehicle that isn't Disposed (`VEHICLE_NOT_COMPANY`, `VEHICLE_DISPOSED`). The "assigned vehicle by default" in AC-31.1 is the form's default (T-4.7), not an API rule. Out of service vehicles can still be washed. On PATCH, a changed vehicle passes the same checks.
- **Photo:** an unused `CAR_WASH_PHOTO` the caller uploaded (`FILE_CATEGORY_MISMATCH`). PATCH may replace it with a new one; the old one is left to the orphan cleanup, as with checklist photos.
- **Photo access:** a `CAR_WASH_PHOTO` file owner, modeled on the odometer photo resolver. Readable when the caller can read the car wash (BR-30); another driver's photo is 404.
- **List:** filters `vehicleId`, `driverId`, and `from`/`to` (on `washDate`); sort `washDate:desc` (default) or `asc`. Drivers are scoped to their own through `accessibleBy` (AC-31.2).
- **Audit and idempotency:** create is audited as `car_wash.created` and is `@Idempotent()`; PATCH is audited as `car_wash.updated` with before and after.
- **TC-BR-07a in checklists:** a Personal vehicle returns 422 `VEHICLE_NOT_COMPANY` (today it's `VEHICLE_NOT_ALLOWED_FOR_DRIVER`). `lockForTrip` also returns the ownership.

## Files
- **Migration (needs approval):** `prisma/schema.prisma` adds `CarWash` from data-model §CarWash, with back-relations on Vehicle, Driver, File, and User. `migrations/{ts}_add_car_washes` creates the table and indexes and grants the runtime privilege role select, insert, and update access to `car_washes` (BR-30).
- `src/car-washes/`:
  - `car-washes.module.ts`, `car-washes.controller.ts`, `car-washes.schemas.ts`, `car-washes.service.ts`
  - `car-wash-view.ts`
  - `car-wash-photo.resolver.ts`
  - registered in `app.module.ts`
- `src/authz/casl-prisma.ts`: drop the `CarWash` placeholder.
- `src/checklists/checklists.service.ts` and `src/vehicles/vehicles.service.ts`: the TC-BR-07a change.
- Tests:
  - `test/car-washes.e2e-spec.ts` and `test/factories/car-wash.factory.ts`.
  - `test/checklists.e2e-spec.ts` gets a Personal vehicle case.
  - The other modules already test TC-BR-07a.

## Tests (TDD, API)
- TC-31.1: a Driver creates a car wash with the driver set to them even if another `driverId` is sent; validation on the location (≤ 100), notes (≤ 2,000), and photo.
- TC-31.2: a Driver lists and gets only their own; another driver's record and photo are 404; a Driver can edit their own.
- TC-32.1:
  - An officer filters by vehicle, driver, and dates.
  - An officer creates for an active driver: 400 without one, `DRIVER_INACTIVE` for an inactive one.
  - An officer edits any record, and the audit diff is written.
- TC-BR-16: `DELETE /car-washes/{id}` → 404.
- TC-IDEM-01 (car washes).
- TC-BR-07a: a Personal vehicle → `VEHICLE_NOT_COMPANY` for car washes and checklists. A Disposed vehicle → `VEHICLE_DISPOSED`.
- Access: 401; Viewer and Fleet Officer can read but get 403 on create.

## Docs impact
- API (`openapi.yaml`, `api-spec.md`):
  - `POST /car-washes` notes: Drivers record for themselves; office roles must send `driverId`.
  - PATCH notes: the same rules, plus the photo replacement.
  - Checklist create notes: `VEHICLE_NOT_COMPANY` for Personal vehicles.
- Change note: `docs/changes/47-car-washes-api.md`.
- PRD, data model, test plan: none.
