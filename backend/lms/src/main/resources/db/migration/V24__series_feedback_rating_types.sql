-- Align series_feedback rating columns with JPA Integer mappings so schema
-- validation passes on app startup against a freshly migrated database.
ALTER TABLE series_feedback
    ALTER COLUMN rating TYPE integer,
    ALTER COLUMN content_rating TYPE integer,
    ALTER COLUMN presenter_rating TYPE integer,
    ALTER COLUMN relevance_rating TYPE integer;
