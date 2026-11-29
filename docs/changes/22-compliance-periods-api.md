# #22 Compliance periods API

- PRD: BR-08 states how the overall status is chosen (Expired, then Missing or Upcoming, then Expiring soon).
- Data model: the overlap constraint uses `'[)'` so a renewal may start on the previous end date (AC-10.1); period CHECKs, the no-delete grant, and the `btree_gist` schema.
- Tech design: the overlap rule, the `compliance` module location, and `VehicleComplianceRegistry`.
- API spec and OpenAPI: `/compliance` sort, `daysLeft`, and filter notes; initial periods at most one per type.
- Test plan: TC-BR-08 wording for an end date of today and the Upcoming mapping.
- Lifts the #20 stand-ins: `createVehicle` accepts `initialPeriods`, `listVehicles` accepts `compliance`, and vehicle responses carry computed compliance.
- Settings: `SettingsService.get` takes an optional transaction client so callers inside one read consistently.
