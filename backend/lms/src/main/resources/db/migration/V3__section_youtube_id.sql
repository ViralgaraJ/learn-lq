-- =============================================================================
-- Sections carry the YouTube video id the embedded player loads. (The original
-- schema deferred all video columns; the frontend uses YouTube embeds, so this
-- single column is all the catalog needs.)
-- =============================================================================

ALTER TABLE sections ADD COLUMN youtube_id varchar(32);
