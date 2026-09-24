-- Device sessions: one row per signed-in device. Refresh tokens rotate inside a
-- session (a "token family"), access tokens carry its id as the `sid` claim, so
-- revoking the session cuts the device off on its next request.
CREATE TABLE user_sessions (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    device_id      varchar(64),
    device_label   varchar(120),
    user_agent     varchar(400),
    ip             varchar(64),
    created_at     timestamptz  NOT NULL DEFAULT now(),
    last_seen_at   timestamptz  NOT NULL DEFAULT now(),
    expires_at     timestamptz  NOT NULL,
    revoked_at     timestamptz,
    revoked_reason varchar(30),
    revoked_by     uuid         REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX idx_user_sessions_user_active ON user_sessions (user_id) WHERE revoked_at IS NULL;

ALTER TABLE refresh_tokens ADD COLUMN session_id uuid REFERENCES user_sessions (id) ON DELETE CASCADE;
CREATE INDEX idx_refresh_tokens_session ON refresh_tokens (session_id);

-- Audit trail of sign-ins, sign-outs and revocations.
CREATE TABLE session_events (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_id   uuid         REFERENCES user_sessions (id) ON DELETE SET NULL,
    type         varchar(30)  NOT NULL,
    actor_id     uuid         REFERENCES users (id) ON DELETE SET NULL,
    ip           varchar(64),
    device_label varchar(120),
    detail       varchar(300),
    created_at   timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_session_events_user ON session_events (user_id, created_at DESC);

-- Device policy, resolved platform → company → user. 0 = unlimited devices.
ALTER TABLE platform_settings
    ADD COLUMN employee_max_devices   int         NOT NULL DEFAULT 1 CHECK (employee_max_devices BETWEEN 0 AND 20),
    ADD COLUMN hr_max_devices         int         NOT NULL DEFAULT 0 CHECK (hr_max_devices BETWEEN 0 AND 20),
    ADD COLUMN admin_max_devices      int         NOT NULL DEFAULT 0 CHECK (admin_max_devices BETWEEN 0 AND 20),
    ADD COLUMN session_limit_mode     varchar(20) NOT NULL DEFAULT 'SIGN_OUT_OLDEST'
        CHECK (session_limit_mode IN ('SIGN_OUT_OLDEST', 'BLOCK_NEW')),
    ADD COLUMN session_lifetime_hours int         NOT NULL DEFAULT 720 CHECK (session_lifetime_hours BETWEEN 1 AND 8760);

-- Company overrides; NULL = use the platform value.
ALTER TABLE companies
    ADD COLUMN employee_max_devices int         CHECK (employee_max_devices BETWEEN 0 AND 20),
    ADD COLUMN hr_max_devices       int         CHECK (hr_max_devices BETWEEN 0 AND 20),
    ADD COLUMN session_limit_mode   varchar(20) CHECK (session_limit_mode IN ('SIGN_OUT_OLDEST', 'BLOCK_NEW'));

-- Per-user exception; NULL = use the company/platform value.
ALTER TABLE users
    ADD COLUMN max_devices_override int CHECK (max_devices_override BETWEEN 0 AND 20);
