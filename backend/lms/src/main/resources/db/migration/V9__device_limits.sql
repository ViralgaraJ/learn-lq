-- Per-user device (concurrent session) limits, admin-configurable, plus a
-- self-service "let me swap a device" request/approval flow.

ALTER TABLE auth_tokens DROP CONSTRAINT auth_tokens_purpose_check;
ALTER TABLE auth_tokens ADD CONSTRAINT auth_tokens_purpose_check
    CHECK (purpose IN ('INVITE', 'PASSWORD_RESET', 'DEVICE_REQUEST'));

-- Singleton row (one platform-wide config). Row is created lazily by the app
-- on first read/write, the same way DataSeeder lazily creates the platform
-- company — see PlatformSettingsService.
CREATE TABLE platform_settings (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    max_devices_per_user  INT NOT NULL DEFAULT 3 CHECK (max_devices_per_user >= 1),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE device_removal_requests (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    refresh_token_id UUID NOT NULL REFERENCES refresh_tokens(id) ON DELETE CASCADE,
    status           VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                         CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    note             VARCHAR(500),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at      TIMESTAMPTZ,
    resolved_by      UUID REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX idx_device_removal_requests_status ON device_removal_requests (status);
CREATE INDEX idx_device_removal_requests_user ON device_removal_requests (user_id);
