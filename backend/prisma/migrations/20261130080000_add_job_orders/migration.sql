CREATE TYPE service_type AS ENUM ('REPAIR', 'MAINTENANCE');
CREATE TYPE job_order_status AS ENUM ('DRAFT', 'FOR_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED');
CREATE TYPE job_order_action AS ENUM ('CREATE', 'SUBMIT', 'RETURN', 'APPROVE', 'START', 'HOLD', 'RESUME', 'COMPLETE', 'CANCEL', 'REOPEN_FOR_CHANGE');
CREATE TYPE counter_type AS ENUM ('JOB_ORDER');

CREATE TABLE job_orders (
    id UUID PRIMARY KEY,
    number VARCHAR(20) NOT NULL,
    number_year INTEGER NOT NULL,
    number_seq INTEGER NOT NULL CHECK (number_seq > 0),
    service_type service_type NOT NULL,
    status job_order_status NOT NULL DEFAULT 'DRAFT',
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    driver_id UUID REFERENCES drivers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    mechanic_id UUID REFERENCES mechanics(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    source_checklist_id UUID,
    date_requested DATE NOT NULL,
    date_started DATE,
    date_completed DATE,
    odometer DECIMAL(10,1),
    complaint TEXT NOT NULL,
    diagnosis TEXT,
    work_description TEXT,
    materials_cost DECIMAL(18,2) NOT NULL DEFAULT 0,
    other_cost DECIMAL(18,2) NOT NULL DEFAULT 0 CHECK (other_cost >= 0),
    total_cost DECIMAL(18,2) NOT NULL DEFAULT 0,
    remarks TEXT,
    return_note TEXT,
    hold_reason VARCHAR(500),
    cancel_reason VARCHAR(500),
    submitted_by_id UUID REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    submitted_at TIMESTAMPTZ(3),
    approved_by_id UUID REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    approved_at TIMESTAMPTZ(3),
    completed_by_id UUID REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    completed_at TIMESTAMPTZ(3),
    created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE job_order_materials (
    id UUID PRIMARY KEY,
    job_order_id UUID NOT NULL REFERENCES job_orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
    line_no INTEGER NOT NULL CHECK (line_no > 0),
    description VARCHAR(200) NOT NULL,
    quantity DECIMAL(12,2) NOT NULL CHECK (quantity > 0),
    unit VARCHAR(20) NOT NULL,
    unit_price DECIMAL(18,2) NOT NULL CHECK (unit_price >= 0),
    line_total DECIMAL(18,2) NOT NULL,
    spare_part_id UUID REFERENCES spare_parts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    remarks VARCHAR(500),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE job_order_events (
    id UUID PRIMARY KEY,
    job_order_id UUID NOT NULL REFERENCES job_orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
    action job_order_action NOT NULL,
    from_status job_order_status,
    to_status job_order_status NOT NULL,
    note TEXT,
    actor_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE document_counters (
    id UUID PRIMARY KEY,
    type counter_type NOT NULL,
    year INTEGER NOT NULL,
    last_value INTEGER NOT NULL DEFAULT 0 CHECK (last_value >= 0),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL
);

ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_job_order_id_fkey
    FOREIGN KEY (job_order_id) REFERENCES job_orders(id) ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX job_orders_number_key ON job_orders (number);
CREATE UNIQUE INDEX job_orders_number_year_number_seq_key ON job_orders (number_year, number_seq);
CREATE INDEX job_orders_status_date_requested_idx ON job_orders (status, date_requested);
CREATE INDEX job_orders_vehicle_id_status_idx ON job_orders (vehicle_id, status);
CREATE INDEX job_orders_vehicle_id_date_requested_idx ON job_orders (vehicle_id, date_requested);
CREATE INDEX job_orders_driver_id_idx ON job_orders (driver_id);
CREATE INDEX job_orders_mechanic_id_idx ON job_orders (mechanic_id);
CREATE INDEX job_orders_source_checklist_id_idx ON job_orders (source_checklist_id);
CREATE INDEX job_orders_submitted_by_id_idx ON job_orders (submitted_by_id);
CREATE INDEX job_orders_approved_by_id_idx ON job_orders (approved_by_id);
CREATE INDEX job_orders_completed_by_id_idx ON job_orders (completed_by_id);
CREATE INDEX job_orders_created_by_id_idx ON job_orders (created_by_id);
CREATE INDEX job_orders_service_type_idx ON job_orders (service_type);
CREATE UNIQUE INDEX job_order_materials_job_order_id_line_no_key ON job_order_materials (job_order_id, line_no);
CREATE INDEX job_order_materials_spare_part_id_idx ON job_order_materials (spare_part_id);
CREATE INDEX job_order_events_job_order_id_created_at_idx ON job_order_events (job_order_id, created_at);
CREATE INDEX job_order_events_actor_id_idx ON job_order_events (actor_id);
CREATE UNIQUE INDEX document_counters_type_year_key ON document_counters (type, year);

GRANT SELECT, INSERT, UPDATE ON job_orders, document_counters TO vms_app;
GRANT SELECT, INSERT, DELETE ON job_order_materials TO vms_app;
GRANT SELECT, INSERT ON job_order_events TO vms_app;
