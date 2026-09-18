package com.viralgaraj.lms.dto;

import java.math.BigDecimal;

/** Secure-video playback + progress payloads. */
public final class VideoDtos {

    private VideoDtos() {
    }

    /** Returned by /videos/{sectionId}/playback after gating. */
    public record PlaybackGrant(
            String manifestUrl,
            BigDecimal durationSeconds,
            BigDecimal furthestPositionSeconds,
            boolean completed) {
    }

    /** Heartbeat from the player (~every 8s). */
    public record ProgressHeartbeat(
            BigDecimal positionSec,
            BigDecimal furthestPositionSec,
            BigDecimal watchedSec) {
    }

    /** Server-authoritative progress after a heartbeat. */
    public record ProgressState(
            BigDecimal furthestPositionSeconds,
            BigDecimal watchPercentage,
            boolean completed) {
    }

    /** A section's uploaded-video status (for the admin upload UI). */
    public record AssetStatus(
            String status,
            BigDecimal durationSeconds,
            boolean hasVideo) {
    }
}
