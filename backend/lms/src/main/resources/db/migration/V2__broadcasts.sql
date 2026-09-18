-- =============================================================================
-- Notifications: admin-composed org-wide broadcasts.
-- The per-user "bell" feed and HR alerts remain derived client-side, so only
-- the persisted broadcast messages need a table here.
-- =============================================================================

CREATE TABLE broadcasts (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid         NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    title      varchar(200) NOT NULL,
    message    text         NOT NULL,
    audience   varchar(20)  NOT NULL CHECK (audience IN ('all', 'employees', 'hr', 'admins')),
    sent_by    uuid         REFERENCES users (id) ON DELETE SET NULL,
    sent_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_broadcasts_company_sent_at ON broadcasts (company_id, sent_at DESC);
