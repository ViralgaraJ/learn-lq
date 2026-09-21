package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.enums.Audience;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class BroadcastDtos {

    private BroadcastDtos() {
    }

    public record CreateBroadcastRequest(
            @NotBlank @Size(max = 120) String title,
            @NotBlank @Size(max = 2000) String message,
            @NotNull Audience audience,
            /** Also email it to everyone it reaches (create only; needs SMTP configured). */
            Boolean sendEmail) {
    }

    /** Mirrors the frontend Broadcast type (src/data/notifications.ts). */
    public record BroadcastResponse(
            String id,
            String title,
            String message,
            Audience audience,
            Instant sentAt,
            /** Null for a global broadcast. */
            String companyId,
            String companyName,
            String sentByName,
            /** Active accounts the message reaches (filled for admins; 0 otherwise). */
            int recipients,
            boolean emailRequested,
            int emailSent,
            int emailFailed) {
    }
}
