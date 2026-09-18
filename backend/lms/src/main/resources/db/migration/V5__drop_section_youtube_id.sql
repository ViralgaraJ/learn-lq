-- =============================================================================
-- Videos are now exclusively admin-uploaded HLS assets (video_assets); the
-- YouTube fallback is removed. Drop the now-unused per-section youtube_id.
-- =============================================================================

ALTER TABLE sections DROP COLUMN IF EXISTS youtube_id;
