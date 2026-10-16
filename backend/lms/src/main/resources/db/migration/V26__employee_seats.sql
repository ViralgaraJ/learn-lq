-- Employee seats: how many employees a company's HR may have, and packages that add more.
-- A company's limit = its base (companies.employee_limit, else the platform default)
-- + the seats of every package granted to it. Active and invited employees use a seat.
ALTER TABLE platform_settings ADD COLUMN default_employee_limit integer NOT NULL DEFAULT 100
    CHECK (default_employee_limit >= 0);

ALTER TABLE companies ADD COLUMN employee_limit integer CHECK (employee_limit >= 0);

-- What admins sell: e.g. "+50 employees".
CREATE TABLE seat_packages (
    id           uuid PRIMARY KEY,
    name         varchar(80)  NOT NULL,
    seats        integer      NOT NULL CHECK (seats > 0),
    price_label  varchar(60),
    description  varchar(300),
    active       boolean      NOT NULL DEFAULT true,
    sort_order   integer      NOT NULL DEFAULT 0,
    created_at   timestamptz  NOT NULL DEFAULT now(),
    updated_at   timestamptz  NOT NULL DEFAULT now()
);

-- HR asking for a package; an admin approves (which adds a grant) or rejects it.
CREATE TABLE seat_requests (
    id             uuid PRIMARY KEY,
    company_id     uuid         NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    package_id     uuid REFERENCES seat_packages (id) ON DELETE SET NULL,
    package_name   varchar(80)  NOT NULL,
    seats          integer      NOT NULL CHECK (seats > 0),
    price_label    varchar(60),
    note           varchar(1000),
    status         varchar(16)  NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
    requested_by   uuid REFERENCES users (id) ON DELETE SET NULL,
    requested_by_name varchar(200) NOT NULL,
    decided_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    decided_by_name varchar(200),
    decided_at     timestamptz,
    decision_note  varchar(1000),
    created_at     timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_seat_requests_status ON seat_requests (status, created_at DESC);
CREATE INDEX idx_seat_requests_company ON seat_requests (company_id, created_at DESC);
-- At most one open request per company.
CREATE UNIQUE INDEX uq_seat_requests_one_pending ON seat_requests (company_id) WHERE status = 'PENDING';

-- Packages a company has (from an approved request, or given directly by an admin).
CREATE TABLE company_seat_grants (
    id             uuid PRIMARY KEY,
    company_id     uuid         NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    package_id     uuid REFERENCES seat_packages (id) ON DELETE SET NULL,
    package_name   varchar(80)  NOT NULL,
    seats          integer      NOT NULL CHECK (seats > 0),
    request_id     uuid REFERENCES seat_requests (id) ON DELETE SET NULL,
    note           varchar(1000),
    granted_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    granted_by_name varchar(200) NOT NULL,
    created_at     timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_company_seat_grants_company ON company_seat_grants (company_id, created_at DESC);

-- A starting catalogue admins can edit.
INSERT INTO seat_packages (id, name, seats, description, sort_order) VALUES
    (gen_random_uuid(), 'Starter add-on', 25, 'Room for 25 more employees.', 1),
    (gen_random_uuid(), 'Growth', 50, 'Room for 50 more employees.', 2),
    (gen_random_uuid(), 'Scale', 100, 'Room for 100 more employees.', 3),
    (gen_random_uuid(), 'Enterprise', 250, 'Room for 250 more employees.', 4);
