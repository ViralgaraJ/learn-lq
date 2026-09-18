-- Multi-tenancy: the course catalog (courses + their sections/quizzes/videos)
-- becomes GLOBAL — shared by every company — while users/departments stay
-- tenant-scoped. Broadcasts may be company-scoped or global (NULL company).

-- ── Courses become global (ownerless) ──────────────────────────────────────
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_company_id_slug_key;
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_company_id_phase_key;
ALTER TABLE courses DROP COLUMN IF EXISTS company_id;

ALTER TABLE courses ADD CONSTRAINT courses_slug_key UNIQUE (slug);
ALTER TABLE courses ADD CONSTRAINT courses_phase_key UNIQUE (phase);

-- ── Broadcasts: NULL company_id = global (shown to every company) ───────────
ALTER TABLE broadcasts ALTER COLUMN company_id DROP NOT NULL;
