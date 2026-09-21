-- Platform-wide settings an admin can change at runtime. Exactly one row (id = 1).
CREATE TABLE platform_settings (
    id                          smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    default_videos_per_release  int         NOT NULL DEFAULT 2  CHECK (default_videos_per_release BETWEEN 1 AND 10),
    default_release_interval_days int       NOT NULL DEFAULT 7  CHECK (default_release_interval_days BETWEEN 1 AND 60),
    default_passing_score_pct   int         NOT NULL DEFAULT 70 CHECK (default_passing_score_pct BETWEEN 1 AND 100),
    completion_threshold_pct    int         NOT NULL DEFAULT 95 CHECK (completion_threshold_pct BETWEEN 50 AND 100),
    self_registration_enabled   boolean     NOT NULL DEFAULT true,
    updated_at                  timestamptz NOT NULL DEFAULT now(),
    updated_by                  uuid        REFERENCES users (id) ON DELETE SET NULL
);
INSERT INTO platform_settings (id) VALUES (1);
