# #43 Checklists API: new trip context, create, list

- API spec: `GET /checklists/new-context` notes define eligible vehicles (open job order = Approved, In progress, or On hold), `lastOdometerOut`, and `openChecklist`; `POST /checklists` notes give the CHECKLIST_OPEN_EXISTS details, the ODOMETER_BELOW_PREVIOUS comparison (highest checklist reading, AC-27.4), the vehicle rule, and the office `driverId` requirement
