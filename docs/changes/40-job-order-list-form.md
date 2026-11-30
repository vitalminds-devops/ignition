# #40 Job order list and form pages

- UI flows: `/job-orders` status chips pick one status at a time, matching the API's single `status` filter (pill buttons with `aria-pressed`). The sidebar's "Awaiting my approval" link uses `?awaitingMyApproval=true`.
- UI flows: `/job-orders/{id}` starts as a read-only details page (header, request, work, cost); #41 adds actions, receipts, timeline, and history.
- Test plan: TC-18.1 and TC-18.2 also run as frontend unit tests (MaterialsEditor totals and part fill); the APPROVAL_WILL_RESET confirmation has a component test; `e2e/job-orders.spec.ts` covers create, edit, and list search.
