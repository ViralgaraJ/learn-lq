-- Feedback an employee leaves on a series once they have finished every lesson in it
-- (one per employee per series). Only admins review and reply; the employee sees the reply.
CREATE TABLE series_feedback (
    id                uuid PRIMARY KEY,
    course_id         uuid        NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    user_id           uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    company_id        uuid        NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    rating            smallint    NOT NULL CHECK (rating BETWEEN 1 AND 5),
    content_rating    smallint    CHECK (content_rating BETWEEN 1 AND 5),
    presenter_rating  smallint    CHECK (presenter_rating BETWEEN 1 AND 5),
    relevance_rating  smallint    CHECK (relevance_rating BETWEEN 1 AND 5),
    would_recommend   boolean,
    comment           text        NOT NULL,
    status            varchar(16) NOT NULL DEFAULT 'NEW',
    reviewed_at       timestamptz,
    reviewed_by       uuid REFERENCES users (id) ON DELETE SET NULL,
    reply             text,
    replied_at        timestamptz,
    replied_by        uuid REFERENCES users (id) ON DELETE SET NULL,
    reply_seen_at     timestamptz,
    edited_at         timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_series_feedback_course_user UNIQUE (course_id, user_id),
    CONSTRAINT ck_series_feedback_status CHECK (status IN ('NEW', 'REVIEWED', 'REPLIED'))
);

CREATE INDEX idx_series_feedback_status_created ON series_feedback (status, created_at DESC);
CREATE INDEX idx_series_feedback_course ON series_feedback (course_id);
CREATE INDEX idx_series_feedback_company ON series_feedback (company_id);
CREATE INDEX idx_series_feedback_user ON series_feedback (user_id);
