package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.enums.Audience;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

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

    /**
     * An edit changes the wording only: who an announcement is for is fixed once it's
     * sent (send a new one to reach other people). {@code audience}, when sent, must match.
     */
    public record UpdateBroadcastRequest(
            @NotBlank @Size(max = 120) String title,
            @NotBlank @Size(max = 2000) String message,
            Audience audience) {
    }

    /** Announcements the caller has opened. */
    public record MarkReadRequest(@NotNull @Size(max = 500) List<String> ids) {
    }

    /** An earlier version of an announcement, replaced at {@code replacedAt}. */
    public record RevisionResponse(String title, String message, Instant replacedAt, String replacedByName) {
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
            /** Active accounts the message reaches (filled for HR / admin views; 0 otherwise). */
            int recipients,
            boolean emailRequested,
            int emailSent,
            int emailFailed,
            /** Last edit; null when never edited. */
            Instant editedAt,
            String editedByName,
            /** Withdrawn announcements only show in HR / admin views. */
            Instant withdrawnAt,
            String withdrawnByName,
            /** People who have opened it (HR / admin views). */
            int seenCount,
            /** Earlier versions kept (HR / admin views). */
            int revisionCount,
            /** When the caller last opened it; null when they haven't. */
            Instant readAt,
            /** Whether the caller may edit or withdraw it. */
            boolean canManage) {
    }
}
