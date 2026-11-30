# #28 Assignments API

- API spec and openapi: `POST /assignments` notes (racing requests get 409 ASSIGNMENT_CHANGED; the note becomes the transfer's end reason "Transferred to {plate}" plus the note, or is kept in the audit entry on a plain assign); `POST /assignments/{id}/end` stores the note as `endReason`; `GET /drivers` no longer says `currentVehicle` and `hasVehicle` wait for T-2.3
- Data model: added the `assignments` CHECKs (end fields set together, end not before start)
- Test plan: none (TC-25.5, TC-26.1 to TC-26.6, TC-07.2, TC-07.3, TC-BR-24, TC-CONF-01 already listed)
