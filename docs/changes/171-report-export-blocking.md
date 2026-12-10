# #171 Keep the API responsive during report exports

- Test plan: TC-39.3 also checks that during a 50,000-row export the longest event loop stall stays under 10% of the export's duration (the old code stalled for 55%, batched exports for about 4%) and that every row appears exactly once.
- Test plan §6.1: added the two CI load test runs for T-6.7 (0 failed requests; slowest report 9.5 s, then 8.2 s with the index).
- Data model: checklists get an index on `(startedAt DESC, id)` for the report export's page order (migration `20261208023458_add_checklists_report_order_index`). The existing `(startedAt, id)` index stays for the office list.
- Tech design, API spec, UI flows: no change. Exports now load and write 2,500-row pages inside one snapshot transaction and check the 50,000-row cap before writing each sheet; the contract and the workbook contents are unchanged.
