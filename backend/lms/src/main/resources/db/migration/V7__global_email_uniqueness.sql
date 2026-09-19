-- Email is meant to be globally unique across all companies (login resolves
-- a user by email alone, with no company-selection step), but the DB only
-- enforced uniqueness per company. That let the app-level exists-check race
-- with a concurrent signup in a different company, and would 500 the login
-- path (IncorrectResultSizeDataAccessException) if a duplicate ever landed.

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_company_id_email_key;

CREATE UNIQUE INDEX users_email_ci_key ON users (LOWER(email));
