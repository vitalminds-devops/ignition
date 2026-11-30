# #26 Drivers API with licenses and field rules

- API spec and openapi: `GET /drivers` notes (`q` matches license numbers only for roles that can read them; `currentVehicle` null and `hasVehicle` no effect until T-2.3); anonymize placeholders; `POST`/`PATCH /users` return 422 DRIVER_LINK_REQUIRED for role DRIVER until T-4.1 (new error code); sign-in treats a Driver whose driver record is inactive as inactive (AC-25.5)
- Data model: `drivers.licenseKey` widened to varchar(50) so `ANON-{id}` fits; anonymize placeholder values listed
- UI flows: none (`/expiring` Licenses tab already described)
- Test plan: none (TC-25.1 to TC-25.4 and the NFR-08 test already listed)
- Data model: the users role/driver CHECK enforces only "no driver link unless role is DRIVER" for now; "Driver users must link one" is added in T-4.1, once Driver users created before linking can be linked
