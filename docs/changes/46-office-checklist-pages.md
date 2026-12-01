# #46 Office checklist pages and job order from checklist

- API spec: `POST /job-orders` notes describe linking with `sourceChecklistId` (readable checklist, same vehicle, create only)
- Data model: `job_orders.source_checklist_id` foreign key to `checklists` (migration `link_job_orders_to_checklists`)
- UI flows: `/checklists/{id}` Edit and Complete as Dialogs; `/job-orders/new?fromChecklist=` prefill details; job order detail links its source checklist
