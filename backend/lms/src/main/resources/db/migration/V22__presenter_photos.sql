-- Presenter photos uploaded by admins. Stored in the database like profile_photos
-- (the browser resizes before upload, so they are small). presenters.photo_url points
-- at the serving endpoint with a version suffix so browsers refetch after a change.
CREATE TABLE presenter_photos (
    presenter_id uuid PRIMARY KEY REFERENCES presenters (id) ON DELETE CASCADE,
    content_type varchar(40) NOT NULL,
    data         bytea       NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now()
);
