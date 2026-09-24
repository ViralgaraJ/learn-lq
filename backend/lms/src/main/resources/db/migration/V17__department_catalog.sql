-- Department catalogue: standard departments defined once (master data) and
-- added to any number of companies. A company's department links to its
-- catalogue entry (catalog_id); company-only departments leave it null.
CREATE TABLE department_catalog (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        varchar(60)  NOT NULL,
    code        varchar(12),
    description varchar(200),
    is_default  boolean      NOT NULL DEFAULT false,
    active      boolean      NOT NULL DEFAULT true,
    sort_order  int          NOT NULL DEFAULT 100,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_department_catalog_name ON department_catalog (lower(name));
CREATE UNIQUE INDEX uq_department_catalog_code ON department_catalog (upper(code)) WHERE code IS NOT NULL;

ALTER TABLE departments
    ADD COLUMN catalog_id      uuid    REFERENCES department_catalog (id) ON DELETE SET NULL,
    -- True once the company renamed its copy; a catalogue rename then leaves it alone.
    ADD COLUMN name_customised boolean NOT NULL DEFAULT false;
-- A company holds each standard department at most once.
CREATE UNIQUE INDEX uq_departments_company_catalog ON departments (company_id, catalog_id) WHERE catalog_id IS NOT NULL;

-- Standard set, pre-ticked when a company is created.
INSERT INTO department_catalog (name, code, is_default, sort_order) VALUES
    ('Engineering',      'ENG', true, 10),
    ('HR',               'HR',  true, 20),
    ('Finance',          'FIN', true, 30),
    ('Sales',            'SAL', true, 40),
    ('Marketing',        'MKT', true, 50),
    ('Operations',       'OPS', true, 60),
    ('Customer Success', 'CS',  true, 70),
    ('IT',               'IT',  true, 80);

-- Every other department name already in use becomes a (non-default) catalogue entry.
INSERT INTO department_catalog (name, is_default, sort_order)
SELECT MIN(d.name), false, 200
FROM departments d
WHERE NOT EXISTS (SELECT 1 FROM department_catalog c WHERE lower(c.name) = lower(d.name))
GROUP BY lower(d.name);

-- Link existing departments by name. If a company somehow has two departments that
-- differ only by case, only the oldest is linked (the unique index allows one).
UPDATE departments d
SET catalog_id = c.id
FROM department_catalog c
WHERE lower(c.name) = lower(d.name)
  AND d.id = (SELECT d2.id FROM departments d2
              WHERE d2.company_id = d.company_id AND lower(d2.name) = lower(d.name)
              ORDER BY d2.created_at, d2.id LIMIT 1);
