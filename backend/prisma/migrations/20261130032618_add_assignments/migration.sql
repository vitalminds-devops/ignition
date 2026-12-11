-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "started_by_id" UUID NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "ended_by_id" UUID,
    "end_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignments_driver_id_started_at_idx" ON "assignments"("driver_id", "started_at");

-- CreateIndex
CREATE INDEX "assignments_vehicle_id_started_at_idx" ON "assignments"("vehicle_id", "started_at");

-- CreateIndex
CREATE INDEX "assignments_started_by_id_idx" ON "assignments"("started_by_id");

-- CreateIndex
CREATE INDEX "assignments_ended_by_id_idx" ON "assignments"("ended_by_id");

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_started_by_id_fkey" FOREIGN KEY ("started_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_ended_by_id_fkey" FOREIGN KEY ("ended_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One current assignment per driver and per vehicle, even when two requests race (BR-24).
CREATE UNIQUE INDEX assignments_one_current_per_driver ON assignments (driver_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX assignments_one_current_per_vehicle ON assignments (vehicle_id) WHERE ended_at IS NULL;

ALTER TABLE "assignments"
    ADD CONSTRAINT assignments_end_recorded CHECK ((ended_at IS NULL) = (ended_by_id IS NULL)),
    ADD CONSTRAINT assignments_end_after_start CHECK (ended_at IS NULL OR ended_at >= started_at);

-- Assignment history is never deleted (BR-25).
GRANT SELECT, INSERT, UPDATE ON assignments TO vms_app;
