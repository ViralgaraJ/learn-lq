-- Profile photos uploaded from the Profile page. Stored in the database (they are
-- small: the browser resizes to 256px before upload) so they work without object
-- storage. users.avatar_url points at the serving endpoint with a version suffix
-- so browsers refetch after a change.
CREATE TABLE profile_photos (
    user_id      uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    content_type varchar(40) NOT NULL,
    data         bytea       NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now()
);
