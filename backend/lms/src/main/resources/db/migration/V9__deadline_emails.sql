-- Automatic deadline emails (due-soon reminder, overdue notice, HR digest).
--
-- company_email_settings: one optional row per company. No row = defaults
-- (everything on, reminder 2 days before, built-in wording). NULL subject/body
-- columns = use the built-in template for that email.
--
-- email_notification_log: one row per email actually delivered, so the daily
-- job never sends the same email twice. The deadline is part of the key so a
-- learner's *next* overdue lesson triggers a fresh email.

CREATE TABLE company_email_settings (
    company_id UUID PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
    reminder_enabled BOOLEAN NOT NULL DEFAULT true,
    reminder_days_before INT NOT NULL DEFAULT 2,
    overdue_employee_enabled BOOLEAN NOT NULL DEFAULT true,
    overdue_hr_enabled BOOLEAN NOT NULL DEFAULT true,
    reminder_subject VARCHAR(200),
    reminder_body TEXT,
    overdue_subject VARCHAR(200),
    overdue_body TEXT,
    hr_subject VARCHAR(200),
    hr_body TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE email_notification_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type VARCHAR(30) NOT NULL,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient VARCHAR(255) NOT NULL,
    course_slug VARCHAR(255) NOT NULL,
    section_position INT NOT NULL,
    deadline DATE NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (type, user_id, course_slug, section_position, deadline, recipient)
);

CREATE INDEX idx_email_notification_log_company ON email_notification_log (company_id, sent_at DESC);
