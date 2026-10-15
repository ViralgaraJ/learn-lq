package com.viralgaraj.lms.dto;

import java.math.BigDecimal;

/** Secure-video playback + progress payloads. */
public final class VideoDtos {

    private VideoDtos() {
    }

    /**
     * Returned by /videos/{sectionId}/playback after gating, and by /rewatch. For a
     * finished lesson with a rewatch limit, manifestUrl is null and rewatchConfirmRequired
     * is set until the learner starts a rewatch (POST /rewatch), which uses one up.
     */
    public record PlaybackGrant(
            String manifestUrl,
            BigDecimal durationSeconds,
            BigDecimal furthestPositionSeconds,
            /** Where the learner last stopped (never past furthest): the player resumes here. */
            BigDecimal lastPositionSeconds,
            boolean completed,
            /** Rewatches allowed for this finished lesson; null = no limit (or not finished). */
            Integer rewatchLimit,
            int rewatchesUsed,
            boolean rewatchConfirmRequired) {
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
            BigDecimal furthestPositionSeconds,
            /** HR: rewatches allowed for a lesson already reviewed to the end; null = no limit. */
            Integer rewatchLimit,
            int rewatchesUsed,
            /** HR: manifestUrl is null until they start a rewatch (POST /review/rewatch). */
            boolean rewatchConfirmRequired) {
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
