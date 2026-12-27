# #363 Reminder send time stops at 18:00

- PRD: added AC-13.5
- API spec: `PATCH /settings` accepts `reminderSendTime` from 00:00 to 18:00; a later time saved earlier is returned as 18:00
- UI flows: Settings offers send times up to 18:00
- Test plan: added TC-13.5
