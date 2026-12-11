-- CreateEnum
CREATE TYPE "fuel_consumer_type" AS ENUM ('VEHICLE', 'CONTAINER');

-- CreateTable
CREATE TABLE "fuel_entries" (
    "id" UUID NOT NULL,
    "purchase_date" DATE NOT NULL,
    "consumer_type" "fuel_consumer_type" NOT NULL,
    "vehicle_id" UUID,
    "container_id" UUID,
    "odometer" DECIMAL(10,1),
    "po_number" VARCHAR(50) NOT NULL,
    "po_amount" DECIMAL(18,2) NOT NULL,
    "actual_amount" DECIMAL(18,2) NOT NULL,
    "liters" DECIMAL(10,3) NOT NULL,
    "sales_invoice" VARCHAR(50),
    "fuel_station_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "site_area_id" UUID NOT NULL,
    "driver_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fuel_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key" UUID NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "path" VARCHAR(200) NOT NULL,
    "status_code" INTEGER,
    "response_body" JSONB,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fuel_entries_purchase_date_idx" ON "fuel_entries"("purchase_date");

-- CreateIndex
CREATE INDEX "fuel_entries_vehicle_id_purchase_date_created_at_idx" ON "fuel_entries"("vehicle_id", "purchase_date", "created_at");

-- CreateIndex
CREATE INDEX "fuel_entries_container_id_purchase_date_idx" ON "fuel_entries"("container_id", "purchase_date");

-- CreateIndex
CREATE INDEX "fuel_entries_fuel_station_id_idx" ON "fuel_entries"("fuel_station_id");

-- CreateIndex
CREATE INDEX "fuel_entries_department_id_idx" ON "fuel_entries"("department_id");

-- CreateIndex
CREATE INDEX "fuel_entries_site_area_id_idx" ON "fuel_entries"("site_area_id");

-- CreateIndex
CREATE INDEX "fuel_entries_driver_id_idx" ON "fuel_entries"("driver_id");

-- CreateIndex
CREATE INDEX "fuel_entries_po_number_idx" ON "fuel_entries"("po_number");

-- CreateIndex
CREATE INDEX "fuel_entries_sales_invoice_idx" ON "fuel_entries"("sales_invoice");

-- CreateIndex
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_user_id_key_key" ON "idempotency_keys"("user_id", "key");

-- AddForeignKey
ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_container_id_fkey" FOREIGN KEY ("container_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_fuel_station_id_fkey" FOREIGN KEY ("fuel_station_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_site_area_id_fkey" FOREIGN KEY ("site_area_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A fuel entry charges exactly one consumer; vehicles record the odometer (AC-14.2).
ALTER TABLE "fuel_entries"
    ADD CONSTRAINT fuel_entries_consumer CHECK (
        (consumer_type = 'VEHICLE' AND vehicle_id IS NOT NULL AND odometer IS NOT NULL AND container_id IS NULL)
        OR (consumer_type = 'CONTAINER' AND container_id IS NOT NULL AND vehicle_id IS NULL AND odometer IS NULL)
    ),
    ADD CONSTRAINT fuel_entries_positive CHECK (po_amount > 0 AND actual_amount > 0 AND liters > 0),
    ADD CONSTRAINT fuel_entries_odometer_not_negative CHECK (odometer IS NULL OR odometer >= 0);

-- Fuel entries are corrected, never deleted (BR-16). Idempotency keys are released and purged.
GRANT SELECT, INSERT, UPDATE ON fuel_entries TO vms_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_keys TO vms_app;
