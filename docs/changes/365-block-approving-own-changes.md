# #365 Block approving your own changes to a job order

- PRD: extended BR-20 and added AC-20.7 (decided by the dev, 2026-12-28)
- Tech design: second self-approval rule in §Permissions; ADR-0003's decision (rules in code) is unchanged
- Data model: added `job_orders.approval_editor_ids`
- API spec: 403 on approve also covers own changes
- Test plan: added TC-20.7
