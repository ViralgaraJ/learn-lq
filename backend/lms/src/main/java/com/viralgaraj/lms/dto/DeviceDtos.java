package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class DeviceDtos {

    private DeviceDtos() {
    }

    /** One active session, as shown to the signed-in-blocked user or an admin. */
    public record DeviceView(String id, String label, String ip, Instant lastActiveAt) {
    }

    /** 409 body when login is blocked by the device limit. */
    public record DeviceLimitResponse(
            String message,
            String code,
            String requestToken,
            List<DeviceView> devices,
            int status,
            String path,
            Instant timestamp) {
    }

    public record CreateRemovalRequestInput(@NotBlank String token, @NotNull UUID deviceId, String note) {
    }

    public record DeviceRemovalRequestView(
            String id,
            String userId,
            String userEmail,
            String userFullName,
            String companyName,
            DeviceView device,
            String status,
            String note,
            Instant createdAt) {
    }

    public record SettingsResponse(int maxDevicesPerUser) {
    }

    public record UpdateSettingsRequest(@Min(1) int maxDevicesPerUser) {
    }
}
