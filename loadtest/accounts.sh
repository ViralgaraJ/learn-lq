#!/usr/bin/env bash
# Runs on a LearnIQ host (through SSM, from the "Load test" workflow) to add or remove the
# temporary load-test company. Only that company is touched: deleting it removes its users
# and everything they did (sessions, progress, reads) through ON DELETE CASCADE.
#   bash accounts.sh backup <s3-uri>     dump the database to S3 first
#   bash accounts.sh create <count> <bcrypt-hash> [watched]   watched: every lesson video already done
#   bash accounts.sh delete
# Accounts are lt-001@loadtest.invalid, lt-002@..., all with the same password. Their email is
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
    count=$2 hash=$3 watched=0
    [ "${4:-}" != watched ] || watched=1
    [[ "$count" =~ ^[0-9]+$ ]] && [ "$count" -ge 1 ] && [ "$count" -le 999 ] || { echo "count must be 1-999" >&2; exit 1; }
    [[ "$hash" =~ ^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$ ]] || { echo "not a bcrypt hash" >&2; exit 1; }
    psql -v company="$COMPANY" -v n="$count" -v hash="$hash" -v watched="$watched" <<'SQL'
BEGIN;
DELETE FROM companies WHERE name = :'company';
WITH c AS (
  -- No device limit: one account may be signed in many times during a test.
  INSERT INTO companies (name, domain, is_active, employee_max_devices) VALUES (:'company', 'loadtest.invalid', true, 0) RETURNING id
), cc AS (
  INSERT INTO company_courses (company_id, course_id) SELECT c.id, co.id FROM c CROSS JOIN courses co
), u AS (
  INSERT INTO users (company_id, email, full_name, role, status, password_hash, joined_at, email_suppressed)
  SELECT c.id, format('lt-%s@loadtest.invalid', lpad(i::text, 3, '0')), format('Load Test %s', i),
         'EMPLOYEE', 'ACTIVE', :'hash', CURRENT_DATE - 365, true
  FROM c CROSS JOIN generate_series(1, :n) AS i
  RETURNING id
)
-- Started a year ago, so the weekly drip has opened every lesson.
INSERT INTO employee_schedules (user_id, program_start_date) SELECT id, CURRENT_DATE - 365 FROM u;
-- A quiz only opens once its lesson's video has been watched.
INSERT INTO video_progress (user_id, section_id, status, watch_percentage, completed_at)
SELECT u.id, s.id, 'COMPLETED', 100, now()
FROM users u JOIN companies c ON c.id = u.company_id CROSS JOIN sections s
WHERE c.name = :'company' AND :watched = 1;
COMMIT;
SQL
    echo "SELECT count(*) || ' load-test accounts ready' FROM users WHERE email LIKE 'lt-%@loadtest.invalid'" | psql -At
    ;;
  delete)
    # What reached the database, to compare with what k6 sent.
    psql -At -v company="$COMPANY" <<'SQL' || true
WITH t AS (SELECT u.id FROM users u JOIN companies c ON c.id = u.company_id WHERE c.name = :'company')
SELECT 'Saved in the database: ' || (SELECT count(*) FROM quiz_attempts q JOIN t ON t.id = q.user_id)
  || ' quiz attempts, video progress for ' || (SELECT count(DISTINCT v.user_id) FROM video_progress v JOIN t ON t.id = v.user_id)
  || ' users, ' || (SELECT count(*) FROM user_sessions s JOIN t ON t.id = s.user_id) || ' sign-ins';
SQL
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
