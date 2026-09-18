package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.enums.Audience;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;

public final class BroadcastDtos {

    private BroadcastDtos() {
    }

    public record CreateBroadcastRequest(
            @NotBlank String title,
            @NotBlank String message,
            @NotNull Audience audience) {
    }

    /** Mirrors the frontend Broadcast type (src/data/notifications.ts). */
    public record BroadcastResponse(
            String id,
            String title,
            String message,
            Audience audience,
            Instant sentAt) {
    }
}
