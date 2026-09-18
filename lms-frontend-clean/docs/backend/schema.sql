-- =============================================================================
-- LMS — PostgreSQL schema (Spring Boot backend)
--
-- Target: PostgreSQL 15+. Intended as the first Flyway migration
-- (e.g. db/migration/V1__init.sql). Resource shapes mirror the frontend types
-- in src/data/* and src/types/index.ts; see docs/backend/README.md for the
-- auth / video / email-notification design that this schema supports.
--
-- Conventions
--   * UUID primary keys via gen_random_uuid() (pgcrypto).
--   * Emails stored as citext (case-insensitive unique).
--   * timestamptz everywhere; dates (programStartDate, joinedAt) as date.
--   * updated_at maintained by the set_updated_at() trigger.
--   * Natural keys the API speaks (course.slug, section.position, presenter.slug)
--     are kept alongside internal UUIDs.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;      -- case-insensitive email

-- ─── Enums ───────────────────────────────────────────────────────────────────
CREATE TYPE user_role            AS ENUM ('ADMIN', 'HR', 'EMPLOYEE');
CREATE TYPE user_status          AS ENUM ('ACTIVE', 'INACTIVE', 'PENDING');
CREATE TYPE oauth_provider       AS ENUM ('google', 'microsoft');
CREATE TYPE course_level         AS ENUM ('Foundational', 'Intermediate', 'Advanced');
CREATE TYPE presenter_social_kind AS ENUM ('linkedin', 'twitter', 'website', 'email');
CREATE TYPE video_status         AS ENUM ('UPLOADING', 'PROCESSING', 'READY', 'FAILED');
CREATE TYPE enrollment_status    AS ENUM ('ENROLLED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE');
CREATE TYPE content_status       AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED');
-- Wire values from src/data/quizzes.ts (NOT the MULTIPLE_CHOICE names in types/index.ts).
CREATE TYPE quiz_question_type   AS ENUM ('single', 'multi', 'truefalse');
CREATE TYPE notification_type    AS ENUM (
  'WELCOME', 'VIDEO_UNLOCK', 'DEADLINE_WARNING', 'QUIZ_AVAILABLE',
  'OVERDUE', 'COMPLETION', 'QUIZ_FAILURE'
);
CREATE TYPE email_trigger_type   AS ENUM ('VIDEO_UNLOCK', 'DEADLINE_WARNING', 'OVERDUE');
CREATE TYPE email_send_status    AS ENUM ('PENDING', 'SENT', 'FAILED');
CREATE TYPE broadcast_audience   AS ENUM ('all', 'employees', 'hr', 'admins');

-- ─── updated_at trigger helper ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- Tenancy & identity
-- =============================================================================

CREATE TABLE companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  domain      text,
  logo_url    text,
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE departments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid        NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);

-- Users covers ADMIN / HR / EMPLOYEE. The frontend's EmployeeRecord is a user
-- with role EMPLOYEE; completedByCourseSlug is derived from video_progress.
CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid        NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  email          citext      NOT NULL,
  full_name      text        NOT NULL,
  avatar_url     text,
  role           user_role   NOT NULL DEFAULT 'EMPLOYEE',
  status         user_status NOT NULL DEFAULT 'PENDING',
  password_hash  text,                       -- NULL for OAuth-only / pre-invite accounts
  department_id  uuid        REFERENCES departments(id) ON DELETE SET NULL,
  joined_at      date        NOT NULL DEFAULT CURRENT_DATE,  -- EmployeeRecord.joinedAt
  last_login_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, email)
);
CREATE INDEX idx_users_company_role ON users (company_id, role);
CREATE INDEX idx_users_department   ON users (department_id);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Linked OAuth identities (Google / Microsoft). /auth/oauth-callback upserts here.
CREATE TABLE oauth_accounts (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid           NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider            oauth_provider NOT NULL,
  provider_account_id text           NOT NULL,
  created_at          timestamptz    NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_account_id)
);
CREATE INDEX idx_oauth_accounts_user ON oauth_accounts (user_id);

-- Rotating refresh tokens (hashed). Access JWTs are stateless.
CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text        NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  user_agent  text,
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);

-- One-time tokens for invite-accept and password-reset (hashed).
CREATE TABLE auth_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     text        NOT NULL CHECK (purpose IN ('INVITE', 'PASSWORD_RESET')),
  token_hash  text        NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_auth_tokens_user ON auth_tokens (user_id, purpose);

-- =============================================================================
-- Presenters
-- =============================================================================

CREATE TABLE presenters (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text        NOT NULL UNIQUE,   -- e.g. 'nayomal-balasuriya' (URL key)
  name        text        NOT NULL,
  title       text        NOT NULL,
  photo_url   text,
  bio         text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_presenters_updated BEFORE UPDATE ON presenters
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE presenter_socials (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  presenter_id uuid                  NOT NULL REFERENCES presenters(id) ON DELETE CASCADE,
  kind         presenter_social_kind NOT NULL,
  label        text                  NOT NULL,
  href         text                  NOT NULL,
  position     int                   NOT NULL DEFAULT 0
);
CREATE INDEX idx_presenter_socials_presenter ON presenter_socials (presenter_id);

-- =============================================================================
-- Catalog: courses → sections (lessons) → video assets
-- =============================================================================

CREATE TABLE courses (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id            uuid         NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  slug                  text         NOT NULL,            -- e.g. 'self-awareness-foundation'
  phase                 int          NOT NULL,            -- 1..N; drives effectiveStart offset
  title                 text         NOT NULL,
  subtitle              text,
  total_duration        text,                              -- display label e.g. '3h 20m'
  level                 course_level NOT NULL,
  thumbnail_url         text,
  is_published          boolean      NOT NULL DEFAULT true,
  -- Drip schedule defaults (per-employee start is computed from employee_schedules):
  default_start_date    date         NOT NULL,
  videos_per_release    int          NOT NULL DEFAULT 2 CHECK (videos_per_release > 0),
  release_interval_days int          NOT NULL DEFAULT 7 CHECK (release_interval_days > 0),
  created_by            uuid         REFERENCES users(id) ON DELETE SET NULL,
  created_at            timestamptz  NOT NULL DEFAULT now(),
  updated_at            timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (company_id, slug),
  UNIQUE (company_id, phase)
);
CREATE TRIGGER trg_courses_updated BEFORE UPDATE ON courses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE course_presenters (
  course_id    uuid NOT NULL REFERENCES courses(id)    ON DELETE CASCADE,
  presenter_id uuid NOT NULL REFERENCES presenters(id) ON DELETE CASCADE,
  position     int  NOT NULL DEFAULT 0,
  PRIMARY KEY (course_id, presenter_id)
);

-- A "section" == a lesson. position is the 1-based sectionId the API/quizzes key on.
CREATE TABLE sections (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id      uuid        NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  position       int         NOT NULL,            -- 1-based lesson number (= sectionId)
  title          text        NOT NULL,
  duration_label text,                             -- display e.g. '12 min'
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, position)
);
CREATE INDEX idx_sections_course ON sections (course_id);
CREATE TRIGGER trg_sections_updated BEFORE UPDATE ON sections
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- One transcoded video per section. Replaces the old section.youtubeId placeholder.
-- Source + HLS output live in PRIVATE S3 buckets; delivery is via CloudFront signed
-- cookies (see README — "not downloadable / no forward-seek").
CREATE TABLE video_assets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id          uuid         NOT NULL UNIQUE REFERENCES sections(id) ON DELETE CASCADE,
  title               text,
  source_s3_bucket    text,                         -- raw upload bucket
  source_s3_key       text,
  hls_s3_bucket       text,                         -- transcoded HLS output bucket
  hls_manifest_key    text,                         -- path to master .m3u8 (CloudFront origin path)
  duration_seconds    int,
  status              video_status NOT NULL DEFAULT 'UPLOADING',
  drm_protected       boolean      NOT NULL DEFAULT false,
  mediaconvert_job_id text,
  created_at          timestamptz  NOT NULL DEFAULT now(),
  updated_at          timestamptz  NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_video_assets_updated BEFORE UPDATE ON video_assets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- Quizzes  (keyed by courseSlug + sectionId on the wire)
-- =============================================================================

CREATE TABLE quizzes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id         uuid        NOT NULL REFERENCES courses(id)  ON DELETE CASCADE,
  section_id        uuid        NOT NULL REFERENCES sections(id) ON DELETE CASCADE, -- lesson the quiz follows
  title             text        NOT NULL,
  passing_score_pct int         NOT NULL CHECK (passing_score_pct BETWEEN 0 AND 100),
  randomize         boolean     NOT NULL DEFAULT false,
  max_attempts      int         NOT NULL DEFAULT 0,   -- 0 = unlimited retries (current rule)
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section_id)                                 -- one quiz per lesson
);
CREATE INDEX idx_quizzes_course ON quizzes (course_id);
CREATE TRIGGER trg_quizzes_updated BEFORE UPDATE ON quizzes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE quiz_questions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id     uuid               NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  position    int                NOT NULL,
  text        text               NOT NULL,
  type        quiz_question_type NOT NULL,
  explanation text,
  UNIQUE (quiz_id, position)
);
CREATE INDEX idx_quiz_questions_quiz ON quiz_questions (quiz_id);

CREATE TABLE quiz_options (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid    NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
  position    int     NOT NULL,
  text        text    NOT NULL,
  is_correct  boolean NOT NULL DEFAULT false,   -- strip from employee-facing reads; grade server-side
  UNIQUE (question_id, position)
);
CREATE INDEX idx_quiz_options_question ON quiz_options (question_id);

-- =============================================================================
-- Enrollment, scheduling & progress
-- =============================================================================

-- HR-set program start date per employee (EmployeeSchedule). Drives the drip:
--   effectiveStart = program_start_date + (course.phase - 1) * 7 days.
-- Fallback when absent: users.joined_at.
CREATE TABLE employee_schedules (
  user_id            uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  program_start_date date        NOT NULL,
  set_by             uuid        REFERENCES users(id) ON DELETE SET NULL,
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_employee_schedules_updated BEFORE UPDATE ON employee_schedules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE enrollments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid              NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  course_id    uuid              NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  status       enrollment_status NOT NULL DEFAULT 'ENROLLED',
  enrolled_at  timestamptz       NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (user_id, course_id)
);
CREATE INDEX idx_enrollments_user   ON enrollments (user_id);
CREATE INDEX idx_enrollments_course ON enrollments (course_id);

-- Per-user, per-lesson video progress. furthest_position_seconds is the monotonic
-- "furthest watched" anchor that powers no-forward-seek + server-derived completion.
CREATE TABLE video_progress (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  uuid           NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  section_id               uuid           NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  enrollment_id            uuid           REFERENCES enrollments(id) ON DELETE SET NULL,
  status                   content_status NOT NULL DEFAULT 'PENDING',
  furthest_position_seconds numeric(10,2) NOT NULL DEFAULT 0,   -- server raises only; never lowers
  last_position_seconds     numeric(10,2) NOT NULL DEFAULT 0,   -- resume point
  watch_percentage          numeric(5,2)  NOT NULL DEFAULT 0,
  completed_at              timestamptz,
  updated_at                timestamptz    NOT NULL DEFAULT now(),
  UNIQUE (user_id, section_id)
);
CREATE INDEX idx_video_progress_user ON video_progress (user_id);
CREATE TRIGGER trg_video_progress_updated BEFORE UPDATE ON video_progress
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Quiz attempt history (CourseUserProgress.attempts). quizPassed is derived:
-- a quiz is passed iff any attempt has passed = true.
CREATE TABLE quiz_attempts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid          NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  quiz_id        uuid          NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  enrollment_id  uuid          REFERENCES enrollments(id) ON DELETE SET NULL,
  attempt_number int           NOT NULL,
  score_pct      numeric(5,2)  NOT NULL,
  passed         boolean       NOT NULL,
  answers        jsonb,                                   -- submitted answers, for server-side re-grade audit
  started_at     timestamptz   NOT NULL DEFAULT now(),
  completed_at   timestamptz,
  UNIQUE (user_id, quiz_id, attempt_number)
);
CREATE INDEX idx_quiz_attempts_user_quiz ON quiz_attempts (user_id, quiz_id);

-- =============================================================================
-- Notifications
-- =============================================================================

-- In-app per-user feed (the bell). Email triggers also write a row here.
CREATE TABLE notifications (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid              NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id        uuid              NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  type              notification_type NOT NULL,
  title             text              NOT NULL,
  message           text,
  is_read           boolean           NOT NULL DEFAULT false,
  metadata          jsonb,
  related_course_id uuid              REFERENCES courses(id)  ON DELETE SET NULL,
  related_section_id uuid             REFERENCES sections(id) ON DELETE SET NULL,
  created_at        timestamptz       NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_unread ON notifications (user_id, is_read, created_at DESC);

-- Email send log: the de-dup + audit table for the three drip triggers.
-- The UNIQUE constraint is the idempotency lock that guarantees "overdue once":
-- the @Scheduled job INSERTs before sending; ON CONFLICT DO NOTHING => never resend.
CREATE TABLE email_notification_log (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id   uuid               NOT NULL REFERENCES users(id)    ON DELETE CASCADE, -- employee or an HR
  subject_employee_id uuid               NOT NULL REFERENCES users(id)    ON DELETE CASCADE, -- the employee the email is about
  section_id          uuid               NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  trigger_type        email_trigger_type NOT NULL,
  scheduled_for       timestamptz        NOT NULL,         -- computed unlockAt / deadlineAt(-3d) / deadlineAt
  status              email_send_status  NOT NULL DEFAULT 'PENDING',
  sent_at             timestamptz,
  provider_message_id text,
  error               text,
  created_at          timestamptz        NOT NULL DEFAULT now(),
  UNIQUE (recipient_user_id, subject_employee_id, section_id, trigger_type)
);
CREATE INDEX idx_email_log_subject ON email_notification_log (subject_employee_id, section_id);
CREATE INDEX idx_email_log_status  ON email_notification_log (status) WHERE status <> 'SENT';

-- Admin org-wide broadcasts (Broadcast).
CREATE TABLE broadcasts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid               NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  title       text               NOT NULL,
  message     text               NOT NULL,
  audience    broadcast_audience NOT NULL DEFAULT 'all',
  sent_by     uuid               REFERENCES users(id) ON DELETE SET NULL,
  sent_at     timestamptz        NOT NULL DEFAULT now()
);
CREATE INDEX idx_broadcasts_company ON broadcasts (company_id, sent_at DESC);
