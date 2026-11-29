# #20 Vehicles API

- API spec and OpenAPI: `listVehicles` gains `isDisposed` (pickers leave out Disposed vehicles, AC-07.5) and notes on the default ownership, effective-status filter, and plate search; the duplicate-plate 409 message and `plateNumber` detail; `updateVehicle` rules for ownership fields; vehicle history needs `read History` (office roles).
- Data model: the exact vehicle CHECKs and the no-delete grant.
- Tech design: `vehicles` module location and `VehicleActivityRegistry`.
- Permissions: new `History` subject, readable by every office role.
