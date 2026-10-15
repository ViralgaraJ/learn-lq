-- Whether a lesson can be watched again once it's finished: employees (video watched, quiz
-- passed) and HR (a review watched to the completion threshold) are set separately.
ALTER TABLE platform_settings
    ADD COLUMN allow_rewatch_completed   boolean NOT NULL DEFAULT true,
    ADD COLUMN hr_allow_rewatch_reviewed boolean NOT NULL DEFAULT true;

-- How far HR has watched a lesson in review. Kept apart from video_progress so a review
-- never counts as anyone's training.
CREATE TABLE review_progress (
    id                        uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                   uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    section_id                uuid          NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
    furthest_position_seconds numeric(10,2) NOT NULL DEFAULT 0,
    completed_at              timestamptz,
    updated_at                timestamptz   NOT NULL DEFAULT now(),
    UNIQUE (user_id, section_id)
);
