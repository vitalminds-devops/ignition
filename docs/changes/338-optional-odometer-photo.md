# #338 Odometer corrections no longer need a new photo

- PRD: AC-30.1 and BR-28 change through the change request of 2026-12-23 (a changed reading keeps its photo unless a new one is added)
- API spec: `PATCH /checklists/{checklistId}` no longer returns `PHOTO_REQUIRED_FOR_READING`; the error code is marked removed (description only; no schema change)
- Test plan: updated AC-30.1 and TC-30.1 (adds FE unit coverage)
