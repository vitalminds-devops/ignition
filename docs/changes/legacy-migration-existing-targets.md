# Legacy migration existing destination matches

- Migration foundation spec: documented exact-plan approval, matched-row snapshot checks on execute and replay, and conservative child merge blockers.
- Legacy migration handoff: recorded natural-key UUID reuse and left disposable preservation and retry verification open.
- Rehearsal table locks now follow the affected application write paths: vehicle, counter, job order, materials, files, driver, compliance period, then receipt. A disposable E2E test held the exact lock, confirmed a concurrent API create waited, then verified it resumed at sequence 11 from a counter floor of 10. The existing 20-request counter test passed. The full E2E run also exposed an unrelated seed assertion expecting 40 reference rows but finding 43.
- PRD, API, data model, and UI flows: no change.
