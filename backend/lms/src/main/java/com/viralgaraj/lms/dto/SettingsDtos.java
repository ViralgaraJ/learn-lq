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
            /* null = no limit. */
            Integer employeeRewatchLimit,
            /* null = no limit. */
            Integer hrRewatchLimit,
            Instant updatedAt,
            String updatedByName) {
    }

    public record UpdatePlatformSettingsRequest(
            @Min(1) @Max(10) int defaultVideosPerRelease,
            @Min(1) @Max(60) int defaultReleaseIntervalDays,
            @Min(1) @Max(100) int defaultPassingScorePct,
            @Min(50) @Max(100) int completionThresholdPct,
            boolean selfRegistrationEnabled,
            /* Times an employee may rewatch a finished lesson; null = no limit, 0 = never. */
            @Min(0) @Max(50) Integer employeeRewatchLimit,
            /* Times HR may rewatch a lesson they've reviewed to the end; null = no limit, 0 = never. */
            @Min(0) @Max(50) Integer hrRewatchLimit) {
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
