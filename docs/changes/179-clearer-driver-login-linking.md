# #179 Clearer driver login linking

- UI flows: §4.2 user form puts Access first; "Linked driver" becomes "Driver record" with "Has login" options, an empty-list hint, and name prefill; `/drivers/{id}` gains the Login row and Admin-only Create login; `/admin/users` saves refresh the driver picker; flow 12 also starts from the driver record
- Test plan: added AC-03.7, AC-03.8, AC-25.6 coverage rows and TC-03.7, TC-03.8, TC-25.6; J9 now starts from Create login on the driver record
