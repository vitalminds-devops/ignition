# #42 T-4.1 Driver logins linked to driver records: plan

## Goal
Admins can create and edit Driver users linked to exactly one driver record (AC-03.3, BR-26). `/auth/me` returns `driverId` and `assignedVehicleId`. The user form gets the Linked driver picker. J9 passes: the Admin creates the login on desktop, and the driver signs in on Pixel 7, changes the password, and lands on `/m`.

## Decisions (defaults the docs leave open)
- The link follows the **effective** role and driverId (the input value, or the current one on edit):
  - Role DRIVER with no driver → 422 `DRIVER_LINK_REQUIRED`.
  - Any other role → `driverId` is forced to null, so changing a Driver to another role clears the link.
- Driver record:
  - Missing → 400 `VALIDATION_FAILED` on `driverId`, the same as a missing department.
  - Inactive → 422 `INACTIVE_REFERENCE`, unless it is the user's current link.
  - Linked to another user → 422 `DRIVER_ALREADY_LINKED`. The service locks the driver row (`FOR UPDATE`) before checking, so of two racing saves, the second sees the first's link.
  - `DRIVER_LINK_REQUIRED` and `DRIVER_ALREADY_LINKED` carry no field details, so the form shows them as an Alert (UI flows).
- `User.driver` is `PersonRef { id, name }`, built with `formatPersonName`. The link is part of `userSelect`, so the audit diff records link changes.
- `assignedVehicleId` comes from the linked driver's current assignment (`endedAt` null).
  - It is read through `accountSelect`, which the session reloads on every request.
  - The same value feeds `AbilityUser.currentAssignmentVehicleId`, which nothing populated before. This switches on the Driver's existing "read own assigned vehicle" rule (auth-adjacent; T-4.7 relies on it).

## Files
**Backend**
- `prisma/migrations/{ts}_require_driver_link/migration.sql` (**needs approval**): replace `users_driver_link_only_for_drivers` with `CHECK ((role = 'DRIVER') = (driver_id IS NOT NULL))`. No data change: the API couldn't create Driver users before, and the dev seed links its two driver accounts. If an unlinked Driver user exists, the migration fails rather than changing data.
- `src/users/users.schemas.ts`: `driverId: idSchema.nullable().optional()`.
- `src/users/users.service.ts`:
  - Remove the `assertNoNewDriverRole` shortcut.
  - Add `resolveDriverLink` with the checks above, plus the race mapping in `saveUsername`.
  - Select `driver` and map it to `PersonRef`.
- `src/auth/auth-account.ts`: the current assignment's vehicle in `accountSelect`, mapped to `assignedVehicleId`.
- `src/auth/session.guards.ts` and `auth.service.ts`: pass `currentAssignmentVehicleId` into the ability.
- `test/factories/user.factory.ts`: a DRIVER user without a `driver` override gets a new driver record, because the tightened CHECK requires one.
- `test/users.e2e-spec.ts`: replace the two shortcut tests with TC-03.3.
- `test/auth.e2e-spec.ts`: `/auth/me` returns `driverId` and `assignedVehicleId`, with and without a current assignment.

**Frontend**
- `src/features/users/schemas.ts`: `driverId` (uuid or `''`), required when the role is DRIVER.
- `src/features/users/user-form.tsx`:
  - The Linked driver Combobox in Access, shown only for Driver, with the options from `GET /drivers?isActive=true`.
  - The current link stays selectable on edit even if it isn't in that list.
  - A role change away from Driver clears the field.
  - `DRIVER_ALREADY_LINKED` and `DRIVER_LINK_REQUIRED` show as an Alert, like `LAST_ADMIN`.
  - The approval switch is already disabled for Drivers.
- `src/features/users/api.ts` and `src/features/auth/session.ts`: the `driver`, `driverId`, and `assignedVehicleId` types. The edit form sends `driverId` when it changes.
- `user-form.test.tsx` and `user-form-dialog.test.tsx`: picker visibility, required validation, the payload, and the alert.
- `e2e/admin-driver-login.spec.ts` (J9). `playwright.config.ts` adds it to `seededTests`.
  - The Admin creates a driver record and a Driver login on the desktop page.
  - The driver signs in in a `browser.newContext({ ...devices['Pixel 7'] })`, changes the password, and lands on `/m` with axe clean.
  - The driver opens `/dashboard` and is redirected to `/m`.
  - The project list doesn't change. J9 signs in as a second seeded Admin, `users.admin.test`, because J1 changes `admin.test`'s password in parallel. The CI Playwright seed and `seed-dev.ts` add it (approved during the build).

## Risks
- The CHECK migration fails on a database that already holds an unlinked Driver user. None can exist through the API.
- Session reload gains one nested select on every request. It goes through the `assignments_one_current_per_driver` index, so the cost is small.
- Switching on `currentAssignmentVehicleId` gives Drivers read access to their assigned vehicle. That's intended (role table), but it was dormant until now.

## Tests (TDD)
- API (TC-03.3):
  - Missing link → `DRIVER_LINK_REQUIRED`.
  - Taken link → `DRIVER_ALREADY_LINKED`, including two parallel creates.
  - Inactive driver → `INACTIVE_REFERENCE`.
  - Unknown driver → 400.
  - Valid link → 201 with `driver { id, name }`.
  - Role change away from Driver → link cleared.
  - Approver plus Driver → still `APPROVER_NOT_ALLOWED_FOR_DRIVER`.
  - `/auth/me` returns the new fields.
  - The CHECK rejects a DRIVER user without a driver (`database.e2e-spec.ts`).
- Component tests as listed. J9 on desktop, then the Pixel 7 context.

## Docs impact
- API (`openapi.yaml`, `api-spec.md`):
  - `User.driver` drops the "Always null in T-1.1" note.
  - `CreateUserRequest` and `UpdateUserRequest` `driverId` become Uuid or null.
  - `POST /users` and `PATCH /users/{id}` notes: the link rules, `DRIVER_LINK_REQUIRED`, `DRIVER_ALREADY_LINKED`, and `INACTIVE_REFERENCE`. The "Until T-4.1" sentence is removed.
- Data model: `users.driverId` loses the "Until T-4.1" note, and the CHECK is enforced.
- Test plan: J9 runs desktop, then a Pixel 7 context in the same spec. No new TC IDs.
- UI flows: none (§4.2 and flow 12 already describe this).
- PRD: none.
- Change note: `docs/changes/42-driver-logins.md`.
