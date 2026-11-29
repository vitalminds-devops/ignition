# #20 Vehicles API

- API spec and OpenAPI: `listVehicles` gains `isDisposed` (pickers leave out Disposed vehicles, AC-07.5) and notes on the default ownership, effective-status filter, and plate search; the duplicate-plate 409 message and `plateNumber` detail; `updateVehicle` rules for ownership fields; vehicle history needs `read History` (office roles).
- Data model: the exact vehicle CHECKs and the no-delete grant.
- Tech design: `vehicles` module location and `VehicleActivityRegistry`.
- Permissions: new `History` subject, readable by every office role.
- Until T-1.7: `createVehicle` refuses `initialPeriods` (AC-04.4) and `listVehicles` refuses `compliance`; Company vehicles report compliance as Missing (true while no periods exist). `currentDriver` and `latestOdometer` stay null until assignments, fuel, checklists, and job orders exist.
- Audit: personal vehicle owner names are masked in audit changes, like other personal names.
