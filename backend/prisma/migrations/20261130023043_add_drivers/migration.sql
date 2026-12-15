-- CreateEnum
CREATE TYPE "license_type" AS ENUM ('PROFESSIONAL', 'NON_PROFESSIONAL');

-- CreateTable
CREATE TABLE "drivers" (
    "id" UUID NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "middle_name" VARCHAR(100),
    "last_name" VARCHAR(100) NOT NULL,
    "birthdate" DATE NOT NULL,
    "contact_number" VARCHAR(16) NOT NULL,
    "partner_id" UUID,
    "license_number" VARCHAR(30) NOT NULL,
    "license_key" VARCHAR(50) NOT NULL,
    "license_type" "license_type" NOT NULL,
    "license_issued_on" DATE NOT NULL,
    "license_expires_on" DATE NOT NULL,
    "license_front_file_id" UUID,
    "license_back_file_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "anonymized_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "drivers_license_key_key" ON "drivers"("license_key");

-- CreateIndex
CREATE UNIQUE INDEX "drivers_license_front_file_id_key" ON "drivers"("license_front_file_id");

-- CreateIndex
CREATE UNIQUE INDEX "drivers_license_back_file_id_key" ON "drivers"("license_back_file_id");

-- CreateIndex
CREATE INDEX "drivers_partner_id_idx" ON "drivers"("partner_id");

-- CreateIndex
CREATE INDEX "drivers_is_active_license_expires_on_idx" ON "drivers"("is_active", "license_expires_on");

-- CreateIndex
CREATE INDEX "drivers_last_name_first_name_idx" ON "drivers"("last_name", "first_name");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_license_front_file_id_fkey" FOREIGN KEY ("license_front_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_license_back_file_id_fkey" FOREIGN KEY ("license_back_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "drivers"
    ADD CONSTRAINT drivers_license_dates_ordered CHECK (license_expires_on > license_issued_on);

-- Only Driver users link to a driver record (AC-03.3). T-4.1 adds "Driver users must link one",
-- once Admins can link the Driver users created before it.
ALTER TABLE "users"
    ADD CONSTRAINT users_driver_link_only_for_drivers CHECK (driver_id IS NULL OR role = 'DRIVER');

-- Drivers are deactivated or anonymized, never deleted (BR-25, NFR-08).
GRANT SELECT, INSERT, UPDATE ON drivers TO vms_app;
