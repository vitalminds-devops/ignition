# #359 Refuse trips over 10,000 km

- API spec: `POST /checklists/{checklistId}/complete` and `PATCH /checklists/{checklistId}` return 422 `TRIP_DISTANCE_TOO_HIGH` over 10,000 km
- UI flows: End trip and the checklist Edit dialog refuse a trip over 10,000 km
- Test plan: added TC-28.4; updated TC-28.3, TC-30.1, and TC-42.1
