# #41 Job order detail page, actions, receipts, and approvals

- UI flows: the Cancel action uses the required-reason Dialog (destructive button) already used for voiding compliance periods, instead of an AlertDialog with a text field.
- UI flows: the vehicle profile Job orders tab lists orders requested in the profile range; its total comes from `GET /vehicles/{id}/summary` so it matches the Overview maintenance cost (non-cancelled).
- UI flows: `/job-orders/{id}` groups the details card, materials table, receipts grid, and timeline under a Details tab next to History. The dashboard placeholder shows an "Awaiting my approval · N" banner for approvers until T-5.2 builds the dashboard.
- Test plan: J3 (`e2e/job-order-lifecycle.spec.ts`) runs with the seeded accounts: maintenance.test creates and submits, and fleet.test (given `can_approve_job_orders` in the Playwright workflow seed) approves. Component tests cover the 409 JOB_ORDER_STATE_CHANGED toast and refetch, the INSUFFICIENT_STOCK list in the Complete dialog, and the required cancel reason. TC-19.2's approval badge stays covered by the navigation test.
