-- Public status page and SLA.
--
-- uptime_samples: one row per minute in which the backend was running and could write to the
-- database (written every 30 s, first write of the minute wins). A missing minute was down.
-- storage_ok is whether video storage answered at the last check; NULL when it isn't checked
-- (no storage configured, or no ready video yet). Rows older than 100 days are deleted daily.
CREATE TABLE uptime_samples (
    minute     timestamptz PRIMARY KEY,
    storage_ok boolean
);

-- Incidents and planned maintenance shown on the status page, posted by admins.
CREATE TABLE status_notices (
    id          uuid PRIMARY KEY,
    kind        varchar(20)  NOT NULL CHECK (kind IN ('INCIDENT', 'MAINTENANCE')),
    -- Incidents only: how bad it is. Maintenance has none.
    impact      varchar(20)  CHECK (impact IN ('DEGRADED', 'OUTAGE')),
    title       varchar(140) NOT NULL,
    message     varchar(2000) NOT NULL,
    starts_at   timestamptz  NOT NULL,
    -- Maintenance only: when it is planned to end.
    ends_at     timestamptz,
    resolved_at timestamptz,
    created_by  uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    CHECK ((kind = 'INCIDENT' AND impact IS NOT NULL) OR (kind = 'MAINTENANCE' AND impact IS NULL AND ends_at IS NOT NULL)),
    CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX status_notices_starts_at ON status_notices (starts_at DESC);

-- Progress updates on a notice ("We've found the cause…", "Fixed").
CREATE TABLE status_notice_updates (
    id         uuid PRIMARY KEY,
    notice_id  uuid NOT NULL REFERENCES status_notices (id) ON DELETE CASCADE,
    message    varchar(2000) NOT NULL,
    resolved   boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX status_notice_updates_notice ON status_notice_updates (notice_id, created_at);
