# #338 Odometer corrections no longer need a new photo

- PRD: no change in this task; AC-30.1 and BR-28 were changed by the change request of 2026-12-27 (#340)
- API spec: `PATCH /checklists/{checklistId}` no longer returns `PHOTO_REQUIRED_FOR_READING`; the error code is marked removed (description only; no schema change)
- UI flows: the checklist Edit dialog and the driver trip edit no longer ask for a new photo
- Test plan: updated AC-30.1 and TC-30.1 (adds FE unit coverage)
