-- CreateIndex
CREATE INDEX "checklists_report_order_idx" ON "checklists"("started_at" DESC, "id");
