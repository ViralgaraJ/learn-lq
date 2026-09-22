-- Which companies can see which courses. Previously the whole catalog was
-- implicitly shared by every company; this makes it opt-in per company, with
-- an admin action required to grant a course to a company (or a company to a
-- course). Backfilled below so nobody loses access to a course they already
-- have on the day this ships — everything from here on is opt-in.
CREATE TABLE company_courses (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    course_id   UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (company_id, course_id)
);

CREATE INDEX idx_company_courses_company ON company_courses (company_id);
CREATE INDEX idx_company_courses_course ON company_courses (course_id);

INSERT INTO company_courses (company_id, course_id)
SELECT c.id, co.id FROM companies c CROSS JOIN courses co;
