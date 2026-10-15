-- Rewatching a finished lesson becomes a number of times instead of on/off.
-- NULL = no limit, 0 = never, N = N more times. Existing switches carry over:
-- on -> no limit, off -> 0.
ALTER TABLE platform_settings
    ADD COLUMN employee_rewatch_limit int CHECK (employee_rewatch_limit BETWEEN 0 AND 50),
    ADD COLUMN hr_rewatch_limit       int CHECK (hr_rewatch_limit BETWEEN 0 AND 50);
UPDATE platform_settings SET
    employee_rewatch_limit = CASE WHEN allow_rewatch_completed THEN NULL ELSE 0 END,
    hr_rewatch_limit       = CASE WHEN hr_allow_rewatch_reviewed THEN NULL ELSE 0 END;
ALTER TABLE platform_settings
    DROP COLUMN allow_rewatch_completed,
    DROP COLUMN hr_allow_rewatch_reviewed;

-- How many times each person has started watching a finished lesson again, and when the
-- latest of those started (opening it again soon after continues that same rewatch).
ALTER TABLE video_progress
    ADD COLUMN rewatch_count   int NOT NULL DEFAULT 0,
    ADD COLUMN last_rewatch_at timestamptz;
ALTER TABLE review_progress
    ADD COLUMN rewatch_count   int NOT NULL DEFAULT 0,
    ADD COLUMN last_rewatch_at timestamptz;
