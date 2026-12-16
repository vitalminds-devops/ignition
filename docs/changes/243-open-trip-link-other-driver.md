# #243 Open trip warning links to another driver's trip

- PRD: clarified AC-27.3 for a Driver refused by another driver's open checklist
- API spec: `POST /checklists` sends the `CHECKLIST_OPEN_EXISTS` id only when the caller can read that checklist
- UI flows: §3 Driver trips Errors covers the no-link message and the Outbox link
- Test plan: updated the AC-27.3 row and TC-27.3
