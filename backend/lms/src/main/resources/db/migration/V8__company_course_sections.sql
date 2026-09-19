-- Courses stay a single shared content library (videos aren't duplicated per
-- company), but each company now gets its own curriculum: which lessons of a
-- course are included, and in what order. No override row for a
-- (company, course, section) = that lesson is included at its natural
-- position, i.e. today's behavior for every company by default.

CREATE TABLE company_course_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    section_position INT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT true,
    display_position INT,
    UNIQUE (company_id, course_id, section_position)
);

CREATE INDEX idx_company_course_sections_lookup ON company_course_sections (company_id, course_id);
