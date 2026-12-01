-- AddForeignKey
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_source_checklist_id_fkey" FOREIGN KEY ("source_checklist_id") REFERENCES "checklists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
