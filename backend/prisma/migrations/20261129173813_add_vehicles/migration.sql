-- CreateEnum
CREATE TYPE "vehicle_ownership" AS ENUM ('COMPANY', 'PERSONAL');

-- CreateEnum
CREATE TYPE "derived_vehicle_status" AS ENUM ('AVAILABLE', 'ASSIGNED', 'UNDER_REPAIR', 'UNDER_MAINTENANCE');

-- CreateEnum
CREATE TYPE "manual_vehicle_status" AS ENUM ('OUT_OF_SERVICE', 'FOR_DISPOSAL', 'DISPOSED');

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "ownership" "vehicle_ownership" NOT NULL,
    "plate_number" VARCHAR(20) NOT NULL,
    "plate_key" VARCHAR(20) NOT NULL,
    "brand" VARCHAR(60) NOT NULL,
    "model" VARCHAR(60) NOT NULL,
    "company_id" UUID,
    "category_id" UUID,
    "partner_id" UUID,
    "mv_number" VARCHAR(30),
    "or_number" VARCHAR(30),
    "has_top_load" BOOLEAN NOT NULL DEFAULT false,
    "owner_first_name" VARCHAR(100),
    "owner_middle_name" VARCHAR(100),
    "owner_last_name" VARCHAR(100),
    "owner_department_id" UUID,
    "derived_status" "derived_vehicle_status" NOT NULL DEFAULT 'AVAILABLE',
    "manual_status" "manual_vehicle_status",
    "manual_status_reason" VARCHAR(500),
    "manual_status_set_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_plate_key_key" ON "vehicles"("plate_key");

-- CreateIndex
CREATE INDEX "vehicles_ownership_manual_status_derived_status_idx" ON "vehicles"("ownership", "manual_status", "derived_status");

-- CreateIndex
CREATE INDEX "vehicles_company_id_idx" ON "vehicles"("company_id");

-- CreateIndex
CREATE INDEX "vehicles_category_id_idx" ON "vehicles"("category_id");

-- CreateIndex
CREATE INDEX "vehicles_partner_id_idx" ON "vehicles"("partner_id");

-- CreateIndex
CREATE INDEX "vehicles_owner_department_id_idx" ON "vehicles"("owner_department_id");

-- CreateIndex
CREATE INDEX "vehicles_brand_model_idx" ON "vehicles"("brand", "model");

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_owner_department_id_fkey" FOREIGN KEY ("owner_department_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Database checks outside Prisma's schema syntax.
ALTER TABLE vehicles
    ADD CONSTRAINT vehicles_company_fields CHECK (
        ownership <> 'COMPANY' OR (
            company_id IS NOT NULL AND category_id IS NOT NULL
            AND owner_first_name IS NULL AND owner_middle_name IS NULL
            AND owner_last_name IS NULL AND owner_department_id IS NULL
        )
    ),
    ADD CONSTRAINT vehicles_personal_fields CHECK (
        ownership <> 'PERSONAL' OR (
            owner_first_name IS NOT NULL AND owner_last_name IS NOT NULL
            AND owner_department_id IS NOT NULL
            AND company_id IS NULL AND category_id IS NULL AND partner_id IS NULL
            AND mv_number IS NULL AND or_number IS NULL AND manual_status IS NULL
        )
    ),
    ADD CONSTRAINT vehicles_manual_status_reason CHECK (
        (manual_status IS NULL) = (manual_status_reason IS NULL)
    );

-- Vehicles are never deleted (BR-06), so the app role gets no DELETE.
GRANT SELECT, INSERT, UPDATE ON vehicles TO vms_app;
