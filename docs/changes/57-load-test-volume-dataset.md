# #57 Load test with a volume dataset

- Test plan: added §6.1 Load test run notes (NFR-01, NFR-13): volume dataset, k6 scenario, the CI `Load test` workflow, run table with the local run (pass) and a row for the staging run.
- Data model: checklists get an index on `(startedAt, id)` for the default list order (migration `20261206084930_add_checklists_started_at_index`). EXPLAIN ANALYZE on the volume dataset: 64 ms parallel seq scan and sort → 0.08 ms index-only scan.
