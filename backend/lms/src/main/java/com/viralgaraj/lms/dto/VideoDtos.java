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
            /** Where the learner last stopped (never past furthest): the player resumes here. */
            BigDecimal lastPositionSeconds,
            boolean completed) {
    }

    /**
     * Returned by /videos/{sectionId}/review (Admin/HR). It never counts as training;
     * canSeek tells the player whether fast-forward is allowed (admins yes, HR no).
     * HR's viewing is tracked (tracksProgress) only to decide whether the lesson may be
     * reviewed again when that is turned off; furthest is where the no-seek guard starts.
     */
    public record ReviewGrant(
            String manifestUrl,
            BigDecimal durationSeconds,
            boolean canSeek,
            boolean tracksProgress,
            BigDecimal furthestPositionSeconds) {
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
