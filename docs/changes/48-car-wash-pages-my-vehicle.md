# #48 Car wash pages and My vehicle

- API spec adds `GET /car-washes/vehicle-options` for searchable, paginated vehicle choices, with the `create CarWash` permission.
- UI flows identifies the picker source and adds the driver's own recent trips on the assigned vehicle to My vehicle. Drivers record a wash on the phone form. Office staff use the list and detail Dialogs, and the Company vehicle profile shows linked wash records.
- Test plan adds TC-31.1a and its access matrix row. TC-06.4 covers My vehicle, and J6 covers a driver recording and viewing a wash on both phone profiles.
