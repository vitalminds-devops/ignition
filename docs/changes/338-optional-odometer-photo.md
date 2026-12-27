# #338 Odometer corrections no longer need a new photo

- PRD: not changed in this task; AC-30.1 and BR-28 still need the change request (a changed reading keeps its photo unless a new one is added)
- API spec: `PATCH /checklists/{checklistId}` no longer returns `PHOTO_REQUIRED_FOR_READING`; the error code is marked removed (description only; no schema change)
- UI flows: the checklist Edit dialog and the driver trip edit no longer ask for a new photo
- Test plan: updated AC-30.1 and TC-30.1 (adds FE unit coverage)
