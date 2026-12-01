# #46 Office checklist pages and job order from checklist

- API spec: `POST /job-orders` sets the link on create. It returns 400 on `sourceChecklistId` for a missing or unreadable checklist, or on `vehicleId` if the checklist belongs to another vehicle. The checklist detail returns the linked job order IDs.
- Data model: `job_orders.source_checklist_id` foreign key to `checklists` (migration `link_job_orders_to_checklists`)
- UI flows: the office list shows issue and overdue badges, filters, and sorting by start time. The detail shows the filer, opens odometer photos, and uses Dialogs for Edit and Complete. The vehicle Trips tab shows the same badges.
- Job order UI: `/job-orders/new?fromChecklist=` prefills the vehicle, driver, odometer, and complaint from the inspection. The form and saved job order link back to the source checklist.
