-- CreateTable
CREATE TABLE "car_washes" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "wash_date" DATE NOT NULL,
    "location" VARCHAR(100) NOT NULL,
    "notes" VARCHAR(2000),
    "photo_file_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "car_washes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "car_washes_photo_file_id_key" ON "car_washes"("photo_file_id");

-- CreateIndex
CREATE INDEX "car_washes_vehicle_id_wash_date_idx" ON "car_washes"("vehicle_id", "wash_date");

-- CreateIndex
CREATE INDEX "car_washes_driver_id_wash_date_idx" ON "car_washes"("driver_id", "wash_date");

-- CreateIndex
CREATE INDEX "car_washes_wash_date_idx" ON "car_washes"("wash_date");

-- CreateIndex
CREATE INDEX "car_washes_created_by_id_idx" ON "car_washes"("created_by_id");

-- AddForeignKey
ALTER TABLE "car_washes" ADD CONSTRAINT "car_washes_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "car_washes" ADD CONSTRAINT "car_washes_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "car_washes" ADD CONSTRAINT "car_washes_photo_file_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "car_washes" ADD CONSTRAINT "car_washes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Car washes are recorded and edited, never deleted (BR-30).
GRANT SELECT, INSERT, UPDATE ON car_washes TO vms_app;
