-- How many people an announcement reached when it was sent. "Seen: X of N" used to
-- recount the audience every time, so people added later inflated N (S2).
ALTER TABLE broadcasts ADD COLUMN recipient_count int CHECK (recipient_count >= 0);

-- Existing announcements: take the number recorded at send time in the audit log
-- ("Sent the announcement "…" to N people"). Ones without such a record stay NULL
-- and keep the old behaviour (the audience as it is now).
UPDATE broadcasts b
SET recipient_count = sub.n
FROM (
    SELECT DISTINCT ON (e.target_id) e.target_id, (substring(e.summary FROM ' to ([0-9]+) (?:people|person)'))::int AS n
    FROM audit_events e
    WHERE e.action = 'BROADCAST_SENT' AND e.target_id IS NOT NULL
      AND e.summary ~ ' to [0-9]+ (people|person)'
    ORDER BY e.target_id, e.occurred_at ASC
) sub
WHERE sub.target_id = b.id AND b.recipient_count IS NULL;
