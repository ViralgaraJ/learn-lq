-- =============================================================================
-- LMS initial schema (PostgreSQL).
-- Flyway owns the schema; Hibernate ddl-auto is 'none'. Column names follow
-- Hibernate's default CamelCaseToUnderscores strategy so entities map 1:1.
-- Enum-like columns are varchar + CHECK (JPA @Enumerated(STRING)-friendly).
-- Video- and notification-specific tables are intentionally omitted for now.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()

-- ─── Tenancy & identity ──────────────────────────────────────────────────────
CREATE TABLE companies (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       varchar(200) NOT NULL,
    domain     varchar(200),
    logo_url   varchar(500),
    is_active  boolean      NOT NULL DEFAULT true,
    created_at timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE departments (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid         NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    name       varchar(120) NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    UNIQUE (company_id, name)
);

CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id    uuid         NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    email         varchar(255) NOT NULL,
    full_name     varchar(200) NOT NULL,
    avatar_url    varchar(500),
    role          varchar(20)  NOT NULL DEFAULT 'EMPLOYEE' CHECK (role IN ('ADMIN', 'HR', 'EMPLOYEE')),
    status        varchar(20)  NOT NULL DEFAULT 'PENDING'  CHECK (status IN ('ACTIVE', 'INACTIVE', 'PENDING')),
    password_hash varchar(100),
    department_id uuid         REFERENCES departments (id) ON DELETE SET NULL,
    joined_at     date         NOT NULL DEFAULT CURRENT_DATE,
    last_login_at timestamptz,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    updated_at    timestamptz  NOT NULL DEFAULT now(),
    UNIQUE (company_id, email)
);
CREATE INDEX idx_users_company_role ON users (company_id, role);
CREATE INDEX idx_users_department ON users (department_id);

CREATE TABLE oauth_accounts (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider            varchar(20)  NOT NULL CHECK (provider IN ('google', 'microsoft')),
    provider_account_id varchar(255) NOT NULL,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_account_id)
);
CREATE INDEX idx_oauth_accounts_user ON oauth_accounts (user_id);

CREATE TABLE refresh_tokens (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash varchar(100) NOT NULL UNIQUE,
    expires_at timestamptz  NOT NULL,
    revoked_at timestamptz,
    user_agent varchar(400),
    ip         varchar(64),
    created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);

CREATE TABLE auth_tokens (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose    varchar(20)  NOT NULL CHECK (purpose IN ('INVITE', 'PASSWORD_RESET')),
    token_hash varchar(100) NOT NULL UNIQUE,
    expires_at timestamptz  NOT NULL,
    used_at    timestamptz,
    created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_auth_tokens_user ON auth_tokens (user_id, purpose);

-- ─── Presenters ──────────────────────────────────────────────────────────────
CREATE TABLE presenters (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug       varchar(120) NOT NULL UNIQUE,
    name       varchar(200) NOT NULL,
    title      varchar(200) NOT NULL,
    photo_url  varchar(500),
    bio        text         NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    updated_at timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE presenter_socials (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    presenter_id uuid         NOT NULL REFERENCES presenters (id) ON DELETE CASCADE,
    kind         varchar(20)  NOT NULL CHECK (kind IN ('linkedin', 'twitter', 'website', 'email')),
    label        varchar(200) NOT NULL,
    href         varchar(500) NOT NULL,
    position     int          NOT NULL DEFAULT 0
);
CREATE INDEX idx_presenter_socials_presenter ON presenter_socials (presenter_id);

-- ─── Catalog ─────────────────────────────────────────────────────────────────
CREATE TABLE courses (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id            uuid         NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    slug                  varchar(120) NOT NULL,
    phase                 int          NOT NULL,
    title                 varchar(200) NOT NULL,
    subtitle              varchar(600),
    total_duration        varchar(40),
    level                 varchar(20)  NOT NULL CHECK (level IN ('Foundational', 'Intermediate', 'Advanced')),
    thumbnail_url         varchar(500),
    is_published          boolean      NOT NULL DEFAULT true,
    default_start_date    date         NOT NULL,
    videos_per_release    int          NOT NULL DEFAULT 2 CHECK (videos_per_release > 0),
    release_interval_days int          NOT NULL DEFAULT 7 CHECK (release_interval_days > 0),
    created_by            uuid         REFERENCES users (id) ON DELETE SET NULL,
    created_at            timestamptz  NOT NULL DEFAULT now(),
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    UNIQUE (company_id, slug),
    UNIQUE (company_id, phase)
);

CREATE TABLE course_presenters (
    course_id    uuid NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    presenter_id uuid NOT NULL REFERENCES presenters (id) ON DELETE CASCADE,
    PRIMARY KEY (course_id, presenter_id)
);

CREATE TABLE sections (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id      uuid         NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    position       int          NOT NULL,
    title          varchar(300) NOT NULL,
    duration_label varchar(40),
    created_at     timestamptz  NOT NULL DEFAULT now(),
    updated_at     timestamptz  NOT NULL DEFAULT now(),
    UNIQUE (course_id, position)
);
CREATE INDEX idx_sections_course ON sections (course_id);

-- ─── Quizzes ─────────────────────────────────────────────────────────────────
CREATE TABLE quizzes (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id         uuid         NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    section_id        uuid         NOT NULL UNIQUE REFERENCES sections (id) ON DELETE CASCADE,
    title             varchar(200) NOT NULL,
    passing_score_pct int          NOT NULL CHECK (passing_score_pct BETWEEN 0 AND 100),
    randomize         boolean      NOT NULL DEFAULT false,
    max_attempts      int          NOT NULL DEFAULT 0,
    created_at        timestamptz  NOT NULL DEFAULT now(),
    updated_at        timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX idx_quizzes_course ON quizzes (course_id);

CREATE TABLE quiz_questions (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_id     uuid        NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE,
    position    int         NOT NULL,
    text        text        NOT NULL,
    type        varchar(20) NOT NULL CHECK (type IN ('single', 'multi', 'truefalse')),
    explanation text,
    UNIQUE (quiz_id, position)
);
CREATE INDEX idx_quiz_questions_quiz ON quiz_questions (quiz_id);

CREATE TABLE quiz_options (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id uuid    NOT NULL REFERENCES quiz_questions (id) ON DELETE CASCADE,
    position    int     NOT NULL,
    text        text    NOT NULL,
    is_correct  boolean NOT NULL DEFAULT false,
    UNIQUE (question_id, position)
);
CREATE INDEX idx_quiz_options_question ON quiz_options (question_id);

-- ─── Scheduling & progress ───────────────────────────────────────────────────
CREATE TABLE employee_schedules (
    user_id            uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    program_start_date date        NOT NULL,
    set_by             uuid        REFERENCES users (id) ON DELETE SET NULL,
    updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE video_progress (
    id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                   uuid           NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    section_id                uuid           NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
    status                    varchar(20)    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED')),
    furthest_position_seconds numeric(10, 2) NOT NULL DEFAULT 0,
    last_position_seconds     numeric(10, 2) NOT NULL DEFAULT 0,
    watch_percentage          numeric(5, 2)  NOT NULL DEFAULT 0,
    completed_at              timestamptz,
    updated_at                timestamptz    NOT NULL DEFAULT now(),
    UNIQUE (user_id, section_id)
);
CREATE INDEX idx_video_progress_user ON video_progress (user_id);

CREATE TABLE quiz_attempts (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    quiz_id        uuid          NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE,
    attempt_number int           NOT NULL,
    score_pct      numeric(5, 2) NOT NULL,
    passed         boolean       NOT NULL,
    answers        text,
    started_at     timestamptz   NOT NULL DEFAULT now(),
    completed_at   timestamptz,
    UNIQUE (user_id, quiz_id, attempt_number)
);
CREATE INDEX idx_quiz_attempts_user_quiz ON quiz_attempts (user_id, quiz_id);
