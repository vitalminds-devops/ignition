# #18 Lookups and settings API

- API spec and OpenAPI: `createLookup` and `updateLookup` document name uniqueness per type (409 CONFLICT with a `name` field detail), the default sortOrder, and no type change; `getSettings` notes `lastReminderRun` is null until T-1.9; `reminderSendTime` pattern narrowed to 30-minute steps (UI flows §4.15); `createUser` and `updateUser` department errors now 422 LOOKUP_TYPE_MISMATCH and INACTIVE_REFERENCE.
- Tech design: `lookups` and `settings` module locations, and the shared lookup-reference check.
