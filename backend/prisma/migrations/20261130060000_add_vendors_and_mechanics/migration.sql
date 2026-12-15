CREATE SEQUENCE vendor_code_seq MAXVALUE 99999999;

CREATE TABLE vendors (
    id UUID PRIMARY KEY,
    code VARCHAR(10) NOT NULL DEFAULT ('V-' || to_char(nextval('vendor_code_seq'), 'FM99990000')),
    name VARCHAR(150) NOT NULL,
    name_key VARCHAR(150) NOT NULL,
    contact_number VARCHAR(16),
    address VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL
);

ALTER SEQUENCE vendor_code_seq OWNED BY vendors.code;
CREATE UNIQUE INDEX vendors_code_key ON vendors (code);
CREATE UNIQUE INDEX vendors_name_key_key ON vendors (name_key);

CREATE TABLE mechanics (
    id UUID PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    middle_name VARCHAR(100),
    last_name VARCHAR(100) NOT NULL,
    contact_number VARCHAR(16),
    address VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ(3) NOT NULL
);

CREATE INDEX mechanics_is_active_last_name_idx ON mechanics (is_active, last_name);

GRANT USAGE ON SEQUENCE vendor_code_seq TO vms_app;
GRANT SELECT, INSERT, UPDATE ON vendors, mechanics TO vms_app;
