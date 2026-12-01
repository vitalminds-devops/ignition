# #42 Driver logins linked to driver records

- API spec: `POST /users` and `PATCH /users/{userId}` enforce the driver link (DRIVER_LINK_REQUIRED, DRIVER_ALREADY_LINKED, INACTIVE_REFERENCE; other roles clear it); `User.driver` and request `driverId` descriptions updated; Users section intro no longer mentions the T-1.1 interim behavior
- Data model: `users.driverId` CHECK now requires the link for Driver users (migration `require_driver_link`)
- Test plan: seeded accounts add `users.admin.test`, the Admin J9 signs in as; J9 covers the driver-only redirect from office pages
