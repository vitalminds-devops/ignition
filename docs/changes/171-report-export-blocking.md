# #171 Keep the API responsive during report exports

- Test plan: TC-39.3 also checks that during a 50,000-row export the longest event loop stall stays under 10% of the export's duration (the old code stalled for 55%, batched exports for about 4%) and that every row appears exactly once.
- Test plan §6.1: load test run for T-6.7 to be added after the `Load test` workflow runs on this branch.
- Tech design, API spec, data model, UI flows: no change. Exports now load and write 2,500-row pages inside one snapshot transaction and check the 50,000-row cap before writing each sheet; the contract and the workbook contents are unchanged.
