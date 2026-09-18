-- =============================================================================
-- Per-section video asset: the HLS package stored in the (private) object
-- bucket. One asset per section; YouTube remains a fallback for sections that
-- don't have an uploaded asset yet. Bytes are only ever served back through the
-- gated streaming proxy, never via a public URL.
-- =============================================================================

CREATE TABLE video_assets (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id       uuid           NOT NULL UNIQUE REFERENCES sections (id) ON DELETE CASCADE,
    status           varchar(20)    NOT NULL DEFAULT 'PENDING'
                         CHECK (status IN ('PENDING', 'UPLOADING', 'PROCESSING', 'READY', 'FAILED')),
    source_key       varchar(500),
    hls_manifest_key varchar(500),
    duration_seconds numeric(10, 2),
    created_at       timestamptz    NOT NULL DEFAULT now(),
    updated_at       timestamptz    NOT NULL DEFAULT now()
);
CREATE INDEX idx_video_assets_section ON video_assets (section_id);
