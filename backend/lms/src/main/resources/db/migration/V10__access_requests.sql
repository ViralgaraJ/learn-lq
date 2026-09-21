-- Self-registered accounts ("Request Access") wait for an admin/HR decision.
-- awaiting_approval = true marks such a request; it is cleared on approve or
-- reject. Accounts created by an admin/HR (invites) are never awaiting approval.
ALTER TABLE users ADD COLUMN awaiting_approval BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX idx_users_awaiting_approval ON users (company_id) WHERE awaiting_approval;
