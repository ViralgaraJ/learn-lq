-- Activity log of every change HR makes (employees, access requests, schedules, devices,
-- broadcasts, their own account), for admins. Who/what is copied as text so an entry
-- still reads correctly after the person or employee it mentions is deleted.
CREATE TABLE audit_events (
    id            uuid PRIMARY KEY,
    occurred_at   timestamptz  NOT NULL DEFAULT now(),
    actor_id      uuid REFERENCES users (id) ON DELETE SET NULL,
    actor_name    varchar(200) NOT NULL,
    actor_email   varchar(255) NOT NULL,
    actor_role    varchar(20)  NOT NULL,
    company_id    uuid REFERENCES companies (id) ON DELETE SET NULL,
    company_name  varchar(200),
    category      varchar(30)  NOT NULL,
    action        varchar(60)  NOT NULL,
    target_type   varchar(30),
    target_id     uuid,
    target_label  varchar(300),
    summary       varchar(600) NOT NULL,
    details       text,
    ip            varchar(64),
    device        varchar(120)
);

CREATE INDEX idx_audit_events_occurred ON audit_events (occurred_at DESC);
CREATE INDEX idx_audit_events_role_occurred ON audit_events (actor_role, occurred_at DESC);
CREATE INDEX idx_audit_events_company ON audit_events (company_id, occurred_at DESC);
CREATE INDEX idx_audit_events_actor ON audit_events (actor_id, occurred_at DESC);
CREATE INDEX idx_audit_events_target ON audit_events (target_id);
