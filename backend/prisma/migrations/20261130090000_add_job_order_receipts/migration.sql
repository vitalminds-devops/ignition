-- CreateTable
CREATE TABLE "job_order_receipts" (
    "id" UUID NOT NULL,
    "job_order_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_order_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "job_order_receipts_file_id_key" ON "job_order_receipts"("file_id");

-- CreateIndex
CREATE INDEX "job_order_receipts_job_order_id_idx" ON "job_order_receipts"("job_order_id");

-- CreateIndex
CREATE INDEX "job_order_receipts_uploaded_by_id_idx" ON "job_order_receipts"("uploaded_by_id");

-- AddForeignKey
ALTER TABLE "job_order_receipts" ADD CONSTRAINT "job_order_receipts_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_receipts" ADD CONSTRAINT "job_order_receipts_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_order_receipts" ADD CONSTRAINT "job_order_receipts_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

GRANT SELECT, INSERT, DELETE ON job_order_receipts TO vms_app;
