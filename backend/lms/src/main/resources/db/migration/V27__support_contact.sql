-- How employees and HR reach the platform's support team: a hotline and a support
-- email, set by an admin. Exactly one row (id = 1); a blank field isn't offered.
CREATE TABLE support_contact (
    id                  smallint     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    hotline_phone       varchar(32),
    hotline_hours       varchar(120),
    support_email       varchar(254),
    email_response_time varchar(120),
    note                varchar(500),
    -- Also on the sign-in page, for people who can't sign in.
    show_on_sign_in     boolean      NOT NULL DEFAULT true,
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    updated_by          uuid         REFERENCES users (id) ON DELETE SET NULL
);
INSERT INTO support_contact (id) VALUES (1);
