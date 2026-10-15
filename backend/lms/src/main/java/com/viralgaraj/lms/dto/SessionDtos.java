package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

import java.time.Instant;
import java.util.List;

/** Device sessions, their audit trail, and the device policy. */
public final class SessionDtos {

    private SessionDtos() {
    }

    /** One signed-in device. {@code current} marks the device making the request. */
    public record SessionResponse(
            String id,
            String deviceLabel,
            String ip,
            Instant createdAt,
            Instant lastSeenAt,
            Instant expiresAt,
            boolean current) {
    }

    public record SessionEventResponse(
            String type,
            String detail,
            String deviceLabel,
            String ip,
            String actorName,
            Instant createdAt) {
    }

    /** The policy in force for one user, and which level it came from ("platform", "company" or "user"). */
    public record EffectivePolicyResponse(
            int maxDevices,
            String limitMode,
            int lifetimeHours,
            String maxDevicesSource) {
    }

    /** Admin/HR view of one user's devices. */
    public record UserSessionsResponse(
            String userId,
            String fullName,
            String role,
            Integer maxDevicesOverride,
            EffectivePolicyResponse policy,
            List<SessionResponse> sessions,
            List<SessionEventResponse> events) {
    }

    public record UpdateDeviceLimitRequest(
            @Min(0) @Max(20) Integer maxDevicesOverride) {
    }

    /** Platform-wide device policy (0 devices = unlimited). */
    public record PlatformSessionPolicy(
            @Min(0) @Max(20) int employeeMaxDevices,
            @Min(0) @Max(20) int hrMaxDevices,
            @Min(0) @Max(20) int adminMaxDevices,
            @NotBlank String limitMode,
            @Min(1) @Max(8760) int lifetimeHours) {
    }

    /** Company overrides; a null field means "use the platform value". */
    public record CompanySessionPolicy(
            @Min(0) @Max(20) Integer employeeMaxDevices,
            @Min(0) @Max(20) Integer hrMaxDevices,
            String limitMode) {
    }

    public record CompanySessionPolicyResponse(
            String companyId,
            CompanySessionPolicy overrides,
            PlatformSessionPolicy platform) {
    }

    /** Body of the 409 returned when a BLOCK_NEW limit refuses a sign-in. */
    /**
     * 409 from sign-in at the device limit. {@code mode} BLOCK_NEW: refused, {@code devices}
     * is only shown. SIGN_OUT_OLDEST: sign in again choosing at least {@code signOutCount}
     * of {@code devices} (evictSessionIds); {@code suggestedSessionIds} are the oldest.
     */
    public record SessionLimitErrorResponse(
            String message,
            String code,
            int status,
            String mode,
            int maxDevices,
            List<SessionResponse> devices,
            int signOutCount,
            List<String> suggestedSessionIds,
            Instant timestamp) {
    }
}
