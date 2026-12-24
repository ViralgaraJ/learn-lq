-- Two-factor sign-in (authenticator app) for platform admins.

ALTER TABLE users
    ADD COLUMN mfa_secret_enc text,          -- AES-256-GCM, base64(iv || ciphertext || tag)
    ADD COLUMN mfa_enabled_at timestamptz,
    ADD COLUMN mfa_last_step  bigint;        -- last accepted TOTP time-step (stops replay)

-- Sessions opened before this release (password only) are refused at refresh for admins.
ALTER TABLE user_sessions
    ADD COLUMN mfa_verified boolean NOT NULL DEFAULT false;

-- Short-lived, single-use link between the password step and the code step.
CREATE TABLE mfa_challenges (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash         varchar(100) NOT NULL UNIQUE,
    purpose            varchar(10)  NOT NULL CHECK (purpose IN ('VERIFY', 'ENROLL')),
    pending_secret_enc text,
    failed_attempts    integer      NOT NULL DEFAULT 0,
    expires_at         timestamptz  NOT NULL,
    verified_at        timestamptz,
    used_at            timestamptz,
    created_at         timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_mfa_challenges_user ON mfa_challenges (user_id);
CREATE INDEX idx_mfa_challenges_expires ON mfa_challenges (expires_at);

CREATE TABLE mfa_recovery_codes (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_hash  varchar(64) NOT NULL,
    used_at    timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_mfa_recovery_codes_user ON mfa_recovery_codes (user_id);
