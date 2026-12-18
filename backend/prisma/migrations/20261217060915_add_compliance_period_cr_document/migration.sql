-- AlterTable
ALTER TABLE "compliance_periods" ADD COLUMN     "cr_document_file_id" UUID;

-- CreateIndex
CREATE INDEX "compliance_periods_cr_document_file_id_idx" ON "compliance_periods"("cr_document_file_id");

-- AddForeignKey
ALTER TABLE "compliance_periods" ADD CONSTRAINT "compliance_periods_cr_document_file_id_fkey" FOREIGN KEY ("cr_document_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
