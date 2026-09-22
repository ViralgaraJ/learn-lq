-- Lets a logged-in user change their own password and email from Profile.
-- Email changes go through a confirmation link (AuthTokenPurpose.EMAIL_CHANGE)
-- sent to the NEW address, so the new email is held here until confirmed.
ALTER TABLE users ADD COLUMN pending_email VARCHAR(254);

ALTER TABLE auth_tokens DROP CONSTRAINT auth_tokens_purpose_check;
ALTER TABLE auth_tokens ADD CONSTRAINT auth_tokens_purpose_check
    CHECK (purpose IN ('INVITE', 'PASSWORD_RESET', 'EMAIL_CHANGE'));
