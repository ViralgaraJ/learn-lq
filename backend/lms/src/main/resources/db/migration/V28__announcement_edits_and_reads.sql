-- Announcements (the broadcasts table) become editable and withdrawable with a full
-- history, and each person's reading of them is recorded on the server.

-- Last edit and withdrawal. A withdrawn announcement is hidden from its readers but kept.
ALTER TABLE broadcasts
    ADD COLUMN updated_at   timestamptz,
    ADD COLUMN updated_by   uuid REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN withdrawn_at timestamptz,
    ADD COLUMN withdrawn_by uuid REFERENCES users (id) ON DELETE SET NULL;

-- Every earlier version of an announcement: the text as it was before each edit.
CREATE TABLE broadcast_revisions (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    broadcast_id uuid         NOT NULL REFERENCES broadcasts (id) ON DELETE CASCADE,
    title        varchar(200) NOT NULL,
    message      text         NOT NULL,
    -- When this version was replaced, and by whom.
    replaced_at  timestamptz  NOT NULL DEFAULT now(),
    replaced_by  uuid         REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX idx_broadcast_revisions_broadcast ON broadcast_revisions (broadcast_id, replaced_at DESC);

-- Who has seen which announcement, and when they last opened it.
CREATE TABLE broadcast_reads (
    broadcast_id uuid        NOT NULL REFERENCES broadcasts (id) ON DELETE CASCADE,
    user_id      uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    read_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (broadcast_id, user_id)
);
CREATE INDEX idx_broadcast_reads_user ON broadcast_reads (user_id);
