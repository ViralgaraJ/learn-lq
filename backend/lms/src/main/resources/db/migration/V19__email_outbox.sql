-- Production email delivery.
--
-- 1. email_outbox: every email the platform sends is written here first (in the
--    same transaction as the change that caused it) and delivered by a background
--    worker with retries, a rate limit and a full audit trail. Suppressed emails
--    (demo accounts, sandbox mode, delivery off) are recorded too, so an admin can
--    see exactly what did and didn't go out.
-- 2. users.email_suppressed: "never email this person" (demo / test accounts).
-- 3. platform_settings: the daily deadline-email job is switched on/off and timed
--    from the admin screen instead of an environment variable.

CREATE TABLE email_outbox (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind            varchar(40)   NOT NULL,
    recipient       varchar(255)  NOT NULL,
    user_id         uuid          REFERENCES users (id) ON DELETE SET NULL,
    subject         varchar(500)  NOT NULL,
    -- Cleared once final for emails that carry one-time links (invites, resets).
    html            text,
    sensitive       boolean       NOT NULL DEFAULT false,
    status          varchar(20)   NOT NULL,
    suppress_reason varchar(120),
    attempts        int           NOT NULL DEFAULT 0,
    next_attempt_at timestamptz   NOT NULL DEFAULT now(),
    last_error      varchar(1000),
    created_at      timestamptz   NOT NULL DEFAULT now(),
    sent_at         timestamptz,
    CONSTRAINT email_outbox_status_chk CHECK (status IN ('QUEUED', 'SENDING', 'SENT', 'FAILED', 'SUPPRESSED'))
);

-- The worker's pick-up query.
CREATE INDEX idx_email_outbox_due ON email_outbox (next_attempt_at) WHERE status IN ('QUEUED', 'SENDING');
CREATE INDEX idx_email_outbox_created ON email_outbox (created_at DESC);
CREATE INDEX idx_email_outbox_recipient ON email_outbox (lower(recipient));

ALTER TABLE users ADD COLUMN email_suppressed boolean NOT NULL DEFAULT false;

-- The built-in demo accounts use real-world domains (acme.com, globex.com, ...);
-- never email them.
UPDATE users SET email_suppressed = true
WHERE lower(email) IN (
    'admin@company.com',
    'hr@acme.com', 'mike.perera@acme.com', 'priya.karunarathna@acme.com',
    'ravindu.jayasinghe@acme.com', 'sarah.johnson@acme.com',
    'hr@globex.com', 'dilani.senanayake@globex.com', 'lisa.fernando@globex.com', 'nimal.bandara@globex.com',
    'hr@initech.com', 'james.silva@initech.com', 'kasun.wijesinghe@initech.com', 'saman.wickrama@initech.com'
);

-- NULL = fall back to the DEADLINE_EMAILS_ENABLED environment variable.
ALTER TABLE platform_settings ADD COLUMN deadline_emails_enabled boolean;
ALTER TABLE platform_settings ADD COLUMN deadline_email_hour smallint NOT NULL DEFAULT 8
    CHECK (deadline_email_hour BETWEEN 0 AND 23);
ALTER TABLE platform_settings ADD COLUMN deadline_emails_last_run date;
