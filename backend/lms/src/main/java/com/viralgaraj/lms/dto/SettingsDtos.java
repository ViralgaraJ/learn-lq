package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import java.time.Instant;

public final class SettingsDtos {

    private SettingsDtos() {
    }

    public record PlatformSettingsResponse(
            int defaultVideosPerRelease,
            int defaultReleaseIntervalDays,
            int defaultPassingScorePct,
            int completionThresholdPct,
            boolean selfRegistrationEnabled,
            boolean allowRewatchCompleted,
            boolean hrAllowRewatchReviewed,
            Instant updatedAt,
            String updatedByName) {
    }

    public record UpdatePlatformSettingsRequest(
            @Min(1) @Max(10) int defaultVideosPerRelease,
            @Min(1) @Max(60) int defaultReleaseIntervalDays,
            @Min(1) @Max(100) int defaultPassingScorePct,
            @Min(50) @Max(100) int completionThresholdPct,
            boolean selfRegistrationEnabled,
            /* null = leave as it is. */
            Boolean allowRewatchCompleted,
            /* null = leave as it is. */
            Boolean hrAllowRewatchReviewed) {
    }

    /** Read-only health of the moving parts, for the admin's system panel. */
    public record SystemStatus(
            boolean database,
            boolean storage,
            boolean emailDelivery,
            boolean deadlineJob,
            String timezone,
            String javaVersion,
            long uptimeSeconds,
            int companies,
            int users,
            int courses) {
    }
}
