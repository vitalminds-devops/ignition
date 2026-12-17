# #254 Editable job order numbers

- API spec: `POST /job-orders` accepts optional `numberSeq` (1–9999) and returns 409 CONFLICT on a used number; added `POST /job-orders/{jobOrderId}/number` (`changeJobOrderNumber`); `allowedActions` adds `changeNumber`; schemas `JobOrderNumberSeq` and `ChangeJobOrderNumberRequest`; CONFLICT covers JO numbers
- UI flows: optional JO number field on the job order form (§4.10, new only); Change JO number Dialog and its 409 handling on job order detail; `action:job-order.change-number` tutorial
- Test plan: updated TC-17.1, TC-BR-19, TC-BR-21 and the AC-17.1 traceability row; added AC-17.4 to AC-17.6 rows and TC-17.4, TC-17.5, TC-17.6
