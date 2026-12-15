-- CreateEnum
CREATE TYPE "checklist_status" AS ENUM ('OPEN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "inspection_result" AS ENUM ('GOOD', 'BAD', 'FOR_REPAIR');

-- CreateTable
CREATE TABLE "checklists" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "origin_site_id" UUID NOT NULL,
    "destination_site_id" UUID NOT NULL,
    "status" "checklist_status" NOT NULL DEFAULT 'OPEN',
    "odometer_in" DECIMAL(10,1) NOT NULL,
    "odometer_in_photo_id" UUID NOT NULL,
    "odometer_out" DECIMAL(10,1),
    "odometer_out_photo_id" UUID,
    "distance" DECIMAL(10,1),
    "completed_at" TIMESTAMPTZ(3),
    "brakes" "inspection_result" NOT NULL,
    "lights" "inspection_result" NOT NULL,
    "oil" "inspection_result" NOT NULL,
    "water" "inspection_result" NOT NULL,
    "battery" "inspection_result" NOT NULL,
    "air" "inspection_result" NOT NULL,
    "gas" "inspection_result" NOT NULL,
    "engine" "inspection_result" NOT NULL,
    "tires" "inspection_result" NOT NULL,
    "tools" "inspection_result" NOT NULL,
    "self" "inspection_result" NOT NULL,
    "has_issues" BOOLEAN NOT NULL DEFAULT false,
    "remarks" TEXT NOT NULL,
    "comments" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_tools" (
    "id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "condition" "inspection_result" NOT NULL,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "checklist_tools_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "checklists_odometer_in_photo_id_key" ON "checklists"("odometer_in_photo_id");

-- CreateIndex
CREATE UNIQUE INDEX "checklists_odometer_out_photo_id_key" ON "checklists"("odometer_out_photo_id");

-- CreateIndex
CREATE INDEX "checklists_vehicle_id_started_at_idx" ON "checklists"("vehicle_id", "started_at");

-- CreateIndex
CREATE INDEX "checklists_driver_id_started_at_idx" ON "checklists"("driver_id", "started_at");

-- CreateIndex
CREATE INDEX "checklists_status_started_at_idx" ON "checklists"("status", "started_at");

-- CreateIndex
CREATE INDEX "checklists_has_issues_started_at_idx" ON "checklists"("has_issues", "started_at");

-- CreateIndex
CREATE INDEX "checklists_origin_site_id_idx" ON "checklists"("origin_site_id");

-- CreateIndex
CREATE INDEX "checklists_destination_site_id_idx" ON "checklists"("destination_site_id");

-- CreateIndex
CREATE INDEX "checklists_created_by_id_idx" ON "checklists"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_tools_checklist_id_line_no_key" ON "checklist_tools"("checklist_id", "line_no");

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_origin_site_id_fkey" FOREIGN KEY ("origin_site_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_destination_site_id_fkey" FOREIGN KEY ("destination_site_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_odometer_in_photo_id_fkey" FOREIGN KEY ("odometer_in_photo_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_odometer_out_photo_id_fkey" FOREIGN KEY ("odometer_out_photo_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_tools" ADD CONSTRAINT "checklist_tools_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One Open checklist per vehicle (BR-27).
CREATE UNIQUE INDEX checklists_one_open_per_vehicle ON checklists (vehicle_id) WHERE status = 'OPEN';

ALTER TABLE "checklists"
    ADD CONSTRAINT checklists_odometer_in_not_negative CHECK (odometer_in >= 0),
    ADD CONSTRAINT checklists_odometer_out_not_below_in CHECK (odometer_out IS NULL OR odometer_out >= odometer_in),
    -- Completed exactly when the odometer out, its photo, and the completion time are all set.
    ADD CONSTRAINT checklists_completion_matches_status CHECK (
        (status = 'COMPLETED') = (odometer_out IS NOT NULL AND odometer_out_photo_id IS NOT NULL AND completed_at IS NOT NULL)
    ),
    ADD CONSTRAINT checklists_out_photo_needs_reading CHECK (odometer_out_photo_id IS NULL OR odometer_out IS NOT NULL);

ALTER TABLE "checklist_tools"
    ADD CONSTRAINT checklist_tools_quantity_positive CHECK (quantity > 0);
