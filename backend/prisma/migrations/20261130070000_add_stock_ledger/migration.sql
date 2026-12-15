CREATE TYPE part_unit AS ENUM ('PIECES', 'SET', 'LITER');
CREATE TYPE part_source AS ENUM ('IN_HOUSE', 'PURCHASED');
CREATE TYPE part_condition AS ENUM ('NEW', 'REFURBISHED', 'USED', 'DAMAGED');
CREATE TYPE stock_movement_type AS ENUM ('RECEIVED', 'ISSUED', 'RETURNED', 'ADJUSTED');
CREATE SEQUENCE spare_part_code_seq MAXVALUE 9999999;

CREATE TABLE spare_parts (
    id UUID PRIMARY KEY,
    code VARCHAR(10) NOT NULL DEFAULT ('SP-' || to_char(nextval('spare_part_code_seq'), 'FM9900000')),
    name VARCHAR(150) NOT NULL,
    unit part_unit NOT NULL,
    source part_source NOT NULL,
    condition part_condition NOT NULL,
    minimum_stock DECIMAL(12,2) NOT NULL DEFAULT 0 CHECK (minimum_stock >= 0),
    current_stock DECIMAL(12,2) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
    last_unit_price DECIMAL(18,2),
    default_vendor_id UUID REFERENCES vendors(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    remarks TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL
);

ALTER SEQUENCE spare_part_code_seq OWNED BY spare_parts.code;
CREATE UNIQUE INDEX spare_parts_code_key ON spare_parts (code);
CREATE INDEX spare_parts_name_idx ON spare_parts (name);
CREATE INDEX spare_parts_default_vendor_id_idx ON spare_parts (default_vendor_id);
CREATE INDEX spare_parts_is_active_current_stock_idx ON spare_parts (is_active, current_stock);

CREATE TABLE stock_movements (
    id UUID PRIMARY KEY,
    spare_part_id UUID NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    type stock_movement_type NOT NULL,
    quantity_change DECIMAL(12,2) NOT NULL,
    stock_after DECIMAL(12,2) NOT NULL CHECK (stock_after >= 0),
    movement_date DATE NOT NULL,
    unit_price DECIMAL(18,2),
    vendor_id UUID REFERENCES vendors(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    vehicle_id UUID REFERENCES vehicles(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    job_order_id UUID,
    reference VARCHAR(100),
    reason VARCHAR(500),
    created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT stock_movements_quantity_sign CHECK (
        CASE type WHEN 'ISSUED' THEN quantity_change < 0
                  WHEN 'ADJUSTED' THEN quantity_change <> 0
                  ELSE quantity_change > 0 END
    ),
    CONSTRAINT stock_movements_vehicle_required CHECK (type NOT IN ('ISSUED', 'RETURNED') OR vehicle_id IS NOT NULL),
    CONSTRAINT stock_movements_reason_required CHECK (type <> 'ADJUSTED' OR (reason IS NOT NULL AND btrim(reason) <> '')),
    CONSTRAINT stock_movements_receipt_price_required CHECK (type <> 'RECEIVED' OR (unit_price IS NOT NULL AND unit_price >= 0)),
    CONSTRAINT stock_movements_job_order_issue CHECK (job_order_id IS NULL OR type = 'ISSUED')
);

CREATE INDEX stock_movements_spare_part_id_created_at_idx ON stock_movements (spare_part_id, created_at);
CREATE INDEX stock_movements_vehicle_id_spare_part_id_idx ON stock_movements (vehicle_id, spare_part_id);
CREATE INDEX stock_movements_job_order_id_idx ON stock_movements (job_order_id);
CREATE INDEX stock_movements_vendor_id_idx ON stock_movements (vendor_id);
CREATE INDEX stock_movements_created_by_id_idx ON stock_movements (created_by_id);
CREATE INDEX stock_movements_movement_date_idx ON stock_movements (movement_date);

GRANT USAGE ON SEQUENCE spare_part_code_seq TO vms_app;
GRANT SELECT, INSERT, UPDATE ON spare_parts TO vms_app;
GRANT SELECT, INSERT ON stock_movements TO vms_app;
