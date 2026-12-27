-- AlterTable
ALTER TABLE "job_orders" ADD COLUMN     "approval_editor_ids" UUID[] DEFAULT ARRAY[]::UUID[];
