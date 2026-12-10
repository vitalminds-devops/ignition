# #44 T-4.3 Checklists API: end trip, corrections, issues, overdue: plan

## Goal
Covers US-28 to US-30, BR-28, and BR-29:
- Drivers end a trip with the odometer out and a photo (`POST /checklists/{id}/complete`).
- Officers correct any checklist, and Drivers their own Open one (`PATCH /checklists/{id}`).
- The list filters by `hasIssues` and `overdue`.

T-4.2 already returns `hasIssues`, `isOverdue`, and `allowedActions` in responses.

## Decisions (what the docs leave open)
- **Complete:**
  - Locks the checklist row first.
  - A Completed checklist → 422 `CHECKLIST_COMPLETED`. This check runs before the permission check, so a Driver also gets 422, as the spec lists, not 403.
  - Out below in → `ODOMETER_OUT_BELOW_IN`.
  - Distance over 1,000 km → `CONFIRMATION_REQUIRED` with `TRIP_DISTANCE_HIGH`. Exactly 1,000 km doesn't ask.
  - The photo must be an unused `ODOMETER_PHOTO` the caller uploaded.
  - Sets `status COMPLETED`, `completedAt` (now), and `distance` (out − in, one decimal, BR-29).
  - Audited as `checklist.completed`.
- **PATCH:**
  - The CASL rule decides who may edit: a Driver only their own Open checklist (403 otherwise, AC-30.3); office roles any checklist.
  - The odometer out can change only on a Completed checklist. On an Open one it's 400 ("Record the odometer out with End trip."). So Drivers can never set it here, without a role check in code.
  - A changed reading (in or out) needs a new photo id, different from the current one: 422 `PHOTO_REQUIRED_FOR_READING` (AC-30.1, BR-28). A new photo goes through `lockForAttachment`.
  - A changed odometer in can't go below the highest reading of the vehicle's *earlier* checklists, the ones started before this one (`ODOMETER_BELOW_PREVIOUS`). Correcting an old trip doesn't collide with later trips.
  - The out ≥ in check and `TRIP_DISTANCE_HIGH` (when a reading changes) apply as on complete, and the distance is recalculated.
  - `inspection` replaces all 11 items and recalculates `hasIssues`. `tools` replaces the list.
  - Site lookups may keep a deactivated current value.
  - Vehicle and driver aren't editable.
  - Audited as `checklist.updated`, with before and after snapshots.
  - A replaced photo becomes unreferenced, and the existing orphan cleanup removes it after 24 h.
- **Filters:**
  - `hasIssues=true|false`.
  - `overdue=true` means Open and started more than 24 h ago; `overdue=false` is the rest.

## Files
- **Migration (needs approval):** `migrations/{ts}_grant_checklist_tool_delete` grants the runtime privilege role permission to delete from `checklist_tools` so a correction can replace the tool lines. No schema change.
- `src/checklists/checklist-rules.ts`: `tripDistanceWarning(distance)` (TC-28.3 unit) and the distance calculation.
- `src/checklists/checklists.schemas.ts`: `completeChecklistSchema`, `updateChecklistSchema`, and the `hasIssues`/`overdue` query params.
- `src/checklists/checklists.service.ts`: `complete`, `update`, and the filters.
- `src/checklists/checklists.controller.ts`: the two routes, `@Audit`.
- Tests:
  - `checklist-rules.spec.ts` (unit).
  - `test/checklists.e2e-spec.ts`: TC-28.1 to TC-28.3, TC-29.1 (list filter), TC-30.1, TC-30.3, TC-CONF-01 (TRIP_DISTANCE_HIGH), and the overdue filter.
  - The TC-30.3 Driver open-only unit test already exists in `ability.factory.spec.ts`.

## Risks
- Completing and editing at the same time: both lock the row, so the second sees the first's result.
- Replaced photos are removed by the orphan job, not kept. The audit log keeps the old photo id only.

## Docs impact
- API (`openapi.yaml`, `api-spec.md`):
  - PATCH notes: the odometer out only on Completed checklists (400 otherwise); the earlier-checklists comparison; `TRIP_DISTANCE_HIGH`; `ODOMETER_OUT_BELOW_IN`.
  - Complete notes: `TRIP_DISTANCE_HIGH` above 1,000 km, and Drivers get `CHECKLIST_COMPLETED` too.
  - List: what `overdue` means.
- Change note: `docs/changes/44-checklist-complete-corrections.md`.
- PRD, data model, test plan: none.
