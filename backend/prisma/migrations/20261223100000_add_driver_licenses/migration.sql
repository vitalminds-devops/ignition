-- CreateTable
CREATE TABLE "driver_licenses" (
    "id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "expires_on" DATE NOT NULL,
    "front_file_id" UUID,
    "back_file_id" UUID,
    "created_by_id" UUID,
    "void_reason" VARCHAR(500),
    "voided_at" TIMESTAMPTZ(3),
    "voided_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "driver_licenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "driver_licenses_front_file_id_key" ON "driver_licenses"("front_file_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_licenses_back_file_id_key" ON "driver_licenses"("back_file_id");

-- CreateIndex
CREATE INDEX "driver_licenses_driver_id_voided_at_expires_on_idx" ON "driver_licenses"("driver_id", "voided_at", "expires_on");

-- CreateIndex
CREATE INDEX "driver_licenses_created_by_id_idx" ON "driver_licenses"("created_by_id");

-- CreateIndex
CREATE INDEX "driver_licenses_voided_by_id_idx" ON "driver_licenses"("voided_by_id");

-- AddForeignKey
ALTER TABLE "driver_licenses" ADD CONSTRAINT "driver_licenses_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_licenses" ADD CONSTRAINT "driver_licenses_front_file_id_fkey" FOREIGN KEY ("front_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_licenses" ADD CONSTRAINT "driver_licenses_back_file_id_fkey" FOREIGN KEY ("back_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_licenses" ADD CONSTRAINT "driver_licenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_licenses" ADD CONSTRAINT "driver_licenses_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Each existing driver's expiry and images become their first license entry (BR-41).
INSERT INTO "driver_licenses" ("id", "driver_id", "expires_on", "front_file_id", "back_file_id", "created_at", "updated_at")
SELECT gen_random_uuid(), "id", "license_expires_on", "license_front_file_id", "license_back_file_id", "created_at", CURRENT_TIMESTAMP
FROM "drivers";

-- DropForeignKey
ALTER TABLE "drivers" DROP CONSTRAINT "drivers_license_front_file_id_fkey";

-- DropForeignKey
ALTER TABLE "drivers" DROP CONSTRAINT "drivers_license_back_file_id_fkey";

-- DropIndex
DROP INDEX "drivers_license_front_file_id_key";

-- DropIndex
DROP INDEX "drivers_license_back_file_id_key";

-- AlterTable
ALTER TABLE "drivers" DROP COLUMN "license_back_file_id",
DROP COLUMN "license_front_file_id";

-- Entries are voided, never deleted (BR-41).
GRANT SELECT, INSERT, UPDATE ON driver_licenses TO vms_app;
