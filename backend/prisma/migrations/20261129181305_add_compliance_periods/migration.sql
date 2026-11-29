-- CreateEnum
CREATE TYPE "compliance_type" AS ENUM ('REGISTRATION', 'INSURANCE');

-- CreateEnum
CREATE TYPE "period_status" AS ENUM ('ACTIVE', 'VOIDED');

-- CreateTable
CREATE TABLE "compliance_periods" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "type" "compliance_type" NOT NULL,
    "reference_number" VARCHAR(50) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "document_file_id" UUID NOT NULL,
    "status" "period_status" NOT NULL DEFAULT 'ACTIVE',
    "void_reason" VARCHAR(500),
    "voided_at" TIMESTAMPTZ(3),
    "voided_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "compliance_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "compliance_periods_vehicle_id_type_status_end_date_idx" ON "compliance_periods"("vehicle_id", "type", "status", "end_date");

-- CreateIndex
CREATE INDEX "compliance_periods_type_status_end_date_idx" ON "compliance_periods"("type", "status", "end_date");

-- CreateIndex
CREATE INDEX "compliance_periods_document_file_id_idx" ON "compliance_periods"("document_file_id");

-- CreateIndex
CREATE INDEX "compliance_periods_voided_by_id_idx" ON "compliance_periods"("voided_by_id");

-- AddForeignKey
ALTER TABLE "compliance_periods" ADD CONSTRAINT "compliance_periods_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_periods" ADD CONSTRAINT "compliance_periods_document_file_id_fkey" FOREIGN KEY ("document_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_periods" ADD CONSTRAINT "compliance_periods_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- btree_gist is database-wide. Parallel test schemas apply this migration at the
-- same time, so serialize the install; the lock is released at commit.
SELECT pg_advisory_xact_lock(hashtext('vms.migrations.btree_gist'));
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

-- Database checks outside Prisma's schema syntax.
ALTER TABLE compliance_periods
    ADD CONSTRAINT compliance_periods_dates CHECK (end_date > start_date),
    ADD CONSTRAINT compliance_periods_void_fields CHECK (
        (status = 'VOIDED') = (
            void_reason IS NOT NULL AND voided_at IS NOT NULL AND voided_by_id IS NOT NULL
        )
        AND (status = 'VOIDED' OR (void_reason IS NULL AND voided_at IS NULL AND voided_by_id IS NULL))
    ),
    -- '[)': a renewal may start on the previous end date (AC-10.1).
    ADD CONSTRAINT compliance_periods_no_overlap EXCLUDE USING gist (
        vehicle_id public.gist_uuid_ops WITH =,
        type public.gist_enum_ops WITH =,
        daterange(start_date, end_date, '[)') WITH &&
    ) WHERE (status = 'ACTIVE');

-- Periods are voided, never deleted (BR-10).
GRANT SELECT, INSERT, UPDATE ON compliance_periods TO vms_app;
