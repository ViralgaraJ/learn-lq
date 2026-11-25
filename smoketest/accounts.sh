#!/usr/bin/env bash
# Runs on a LearnIQ host (through SSM, from the "Smoke test" workflow) to add or remove the
# temporary smoke-test company: one ADMIN, one HR and one EMPLOYEE. Only that company is
# touched: deleting it removes its users and everything they did through ON DELETE CASCADE.
#   bash accounts.sh create <bcrypt-hash> <employee-email>
#   bash accounts.sh delete
# The admin and HR are smoke-admin@ / smoke-hr@smoketest.invalid and are never emailed. The
# employee gets the real address given (a plus-address of the person running the test), so
# the email check can send them a password reset.
set -euo pipefail
cd /opt/learniq
COMPANY='Smoke Test (temporary)'
psql() { docker compose exec -T db psql -U lms -d lms -v ON_ERROR_STOP=1 -q "$@"; }

case "${1:-}" in
  create)
    hash=$2 email=$3
    [[ "$hash" =~ ^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$ ]] || { echo "not a bcrypt hash" >&2; exit 1; }
    [[ "$email" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "not an email address" >&2; exit 1; }
    psql -v company="$COMPANY" -v hash="$hash" -v email="$email" <<'SQL'
BEGIN;
DELETE FROM companies WHERE name = :'company';
WITH c AS (
  INSERT INTO companies (name, domain, is_active) VALUES (:'company', 'smoketest.invalid', true) RETURNING id
), cc AS (
  INSERT INTO company_courses (company_id, course_id) SELECT c.id, co.id FROM c CROSS JOIN courses co
), u AS (
  INSERT INTO users (company_id, email, full_name, role, status, password_hash, joined_at, email_suppressed)
  SELECT c.id, v.email, v.name, v.role, 'ACTIVE', :'hash', CURRENT_DATE - 365, v.suppressed
  FROM c CROSS JOIN (VALUES
    ('smoke-admin@smoketest.invalid', 'Smoke Test Admin', 'ADMIN', true),
    ('smoke-hr@smoketest.invalid', 'Smoke Test HR', 'HR', true),
    (:'email', 'Smoke Test Employee', 'EMPLOYEE', false)
  ) AS v(email, name, role, suppressed)
  RETURNING id, role
)
-- Started a year ago, so the weekly drip has opened every lesson.
INSERT INTO employee_schedules (user_id, program_start_date)
SELECT id, CURRENT_DATE - 365 FROM u WHERE role = 'EMPLOYEE';
COMMIT;
SQL
    echo "Smoke-test company and 3 accounts ready"
    ;;
  delete)
    psql -v company="$COMPANY" <<'SQL'
BEGIN;
-- Their sign-ins and page views in the activity log; real users' entries stay.
DELETE FROM audit_events WHERE company_id = (SELECT id FROM companies WHERE name = :'company')
   OR actor_email LIKE 'smoke-%@smoketest.invalid'
   OR actor_id IN (SELECT u.id FROM users u JOIN companies c ON c.id = u.company_id WHERE c.name = :'company');
DELETE FROM companies WHERE name = :'company';
COMMIT;
SQL
    left=$(psql -At -v company="$COMPANY" <<'SQL'
SELECT count(*) FROM companies WHERE name = :'company';
SQL
)
    [ "$left" = 0 ] || { echo "The smoke-test company is still there" >&2; exit 1; }
    echo "Smoke-test company and accounts removed"
    ;;
  *)
    echo "usage: accounts.sh create <hash> <employee-email> | delete" >&2; exit 1 ;;
esac
