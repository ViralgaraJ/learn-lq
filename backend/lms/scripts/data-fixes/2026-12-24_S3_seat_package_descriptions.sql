-- S3: seat package descriptions said "Room for 25/50/100/250 more employees" after the
-- packages were changed to +100/+200/+500/+1000. The screens now generate that line from
-- the seat number, so clear descriptions that only restate it. Real notes are untouched.
--
-- RUN BY HAND, reviewed, in a transaction. Not a Flyway migration on purpose: deploying
-- must not change production data by itself.

BEGIN;

-- 1. Look first.
SELECT id, name, seats, description
FROM seat_packages
WHERE description ~* '^\s*room for [0-9,]+ more employees?\.?\s*$';

-- 2. Clear them.
UPDATE seat_packages
SET description = NULL
WHERE description ~* '^\s*room for [0-9,]+ more employees?\.?\s*$';

-- 3. Check, then COMMIT (or ROLLBACK).
SELECT id, name, seats, description FROM seat_packages ORDER BY sort_order;
-- COMMIT;
