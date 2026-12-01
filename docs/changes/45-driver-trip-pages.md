# #45 Driver home and trip pages

- UI flows: `/m/trips*` adds the trips list layout and how Edit works (step form prefilled, changed fields only, new photo for a changed odometer in)
- Test plan: J2 sets up its own data through the API as `users.admin.test`
- UI flows: sitemap adds `/m/trips/{id}/end` and `/m/trips/{id}/edit`; driver form pages hide the bottom tabs
