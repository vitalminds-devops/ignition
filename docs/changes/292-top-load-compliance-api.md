# #292 Top load compliance API, status, and reminders

- Data model: `ComplianceType` adds `TOP_LOAD`; CompliancePeriod notes cover top load (one document, US-46)
- API spec: `ComplianceType` adds `TOP_LOAD`; `ComplianceStatus` adds `NOT_APPLICABLE`; `VehicleCompliance` and `ComplianceRow` add `topLoad`; `ReminderKind` adds `TOP_LOAD`; `POST /vehicles/{vehicleId}/compliance-periods` and `POST /vehicles` return 422 `TOP_LOAD_NOT_APPLICABLE` when `hasTopLoad` is off (new domain error code); top load periods refuse `crDocumentFileId`; `initialPeriods` allows up to 3; `GET /compliance`, `GET /reminders`, and the compliance report cover top load
- Test plan: added AC-46.1 to AC-46.4 to the coverage matrix and TC-46.1 to TC-46.4; updated AC-12.1, TC-12.1, TC-13.2, and TC-BR-08
