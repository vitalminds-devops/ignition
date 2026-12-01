# #44 Checklists API: end trip, corrections, issues, overdue

- API spec: `PATCH /checklists/{checklistId}` notes (photo rule, earlier-checklist odometer comparison, odometer out only on Completed, TRIP_DISTANCE_HIGH, tool and inspection replacement); `POST /checklists/{checklistId}/complete` notes (CHECKLIST_COMPLETED for Drivers too, distance and completedAt); `GET /checklists` defines `hasIssues` and `overdue`
