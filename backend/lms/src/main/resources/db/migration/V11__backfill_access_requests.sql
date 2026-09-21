-- Requests submitted through "Request Access" before V10 existed have no
-- awaiting_approval flag. They are recognisable: still PENDING, no password
-- and never issued an invite token (accounts an admin/HR created always get one).
UPDATE users u
SET awaiting_approval = true
WHERE u.status = 'PENDING'
  AND u.role = 'EMPLOYEE'
  AND u.password_hash IS NULL
  AND NOT EXISTS (SELECT 1 FROM auth_tokens t WHERE t.user_id = u.id AND t.purpose = 'INVITE');
