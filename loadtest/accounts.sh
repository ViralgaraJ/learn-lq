#!/usr/bin/env bash
# Runs on a LearnIQ host (through SSM, from the "Load test" workflow) to add or remove the
# temporary load-test company. Only that company is touched: deleting it removes its users
# and everything they did (sessions, progress, reads) through ON DELETE CASCADE.
#   bash accounts.sh backup <s3-uri>     dump the database to S3 first
#   bash accounts.sh create <count> <bcrypt-hash>
#   bash accounts.sh delete
# Accounts are lt-01@loadtest.invalid, lt-02@..., all with the same password. Their email is
# suppressed and .invalid never resolves, so nothing is ever mailed.
set -euo pipefail
cd /opt/learniq
COMPANY='Load Test (temporary)'
psql() { docker compose exec -T db psql -U lms -d lms -v ON_ERROR_STOP=1 -q "$@"; }

case "${1:-}" in
  backup)
    docker compose exec -T db pg_dump -U lms lms | gzip | aws s3 cp - "$2" --region ap-south-1
    echo "Backed up to $2"
    ;;
  create)
    count=$2 hash=$3
    [[ "$count" =~ ^[0-9]+$ ]] && [ "$count" -ge 1 ] && [ "$count" -le 99 ] || { echo "count must be 1-99" >&2; exit 1; }
    [[ "$hash" =~ ^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$ ]] || { echo "not a bcrypt hash" >&2; exit 1; }
    psql -v company="$COMPANY" -v n="$count" -v hash="$hash" <<'SQL'
BEGIN;
DELETE FROM companies WHERE name = :'company';
WITH c AS (
  INSERT INTO companies (name, domain, is_active) VALUES (:'company', 'loadtest.invalid', true) RETURNING id
), cc AS (
  INSERT INTO company_courses (company_id, course_id) SELECT c.id, co.id FROM c CROSS JOIN courses co
), u AS (
  INSERT INTO users (company_id, email, full_name, role, status, password_hash, joined_at, email_suppressed)
  SELECT c.id, format('lt-%s@loadtest.invalid', lpad(i::text, 2, '0')), format('Load Test %s', i),
         'EMPLOYEE', 'ACTIVE', :'hash', CURRENT_DATE - 365, true
  FROM c CROSS JOIN generate_series(1, :n) AS i
  RETURNING id
)
-- Started a year ago, so the weekly drip has opened every lesson.
INSERT INTO employee_schedules (user_id, program_start_date) SELECT id, CURRENT_DATE - 365 FROM u;
COMMIT;
SQL
    echo "SELECT count(*) || ' load-test accounts ready' FROM users WHERE email LIKE 'lt-%@loadtest.invalid'" | psql -At
    ;;
  delete)
    psql -v company="$COMPANY" <<'SQL'
BEGIN;
-- Their sign-ins and page views in the activity log; real users' entries stay.
DELETE FROM audit_events WHERE company_id = (SELECT id FROM companies WHERE name = :'company')
   OR actor_email LIKE 'lt-%@loadtest.invalid';
DELETE FROM companies WHERE name = :'company';
COMMIT;
SQL
    left=$(echo "SELECT count(*) FROM users WHERE email LIKE 'lt-%@loadtest.invalid'" | psql -At)
    [ "$left" = 0 ] || { echo "$left load-test users are still there" >&2; exit 1; }
    echo "Load-test company and accounts removed"
    ;;
  *)
    echo "usage: accounts.sh backup <s3-uri> | create <count> <hash> | delete" >&2; exit 1 ;;
esac
