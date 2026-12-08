# #171 Keep the API responsive during report exports

- Test plan: TC-39.3 also checks that a 50,000-row export never stalls the event loop for 1 s or more and that every row appears exactly once.
- Test plan §6.1: load test run for T-6.7 to be added after the `Load test` workflow runs on this branch.
- Tech design, API spec, data model, UI flows: no change. Exports now load and write rows in batches inside one snapshot transaction; the contract and the workbook contents are unchanged.
