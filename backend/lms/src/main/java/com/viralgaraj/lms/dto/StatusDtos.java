package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.StatusNotice;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class StatusDtos {

    private StatusDtos() {
    }

    /** OPERATIONAL < MAINTENANCE < DEGRADED < OUTAGE (worst wins for the overall state). */
    public enum State { OPERATIONAL, MAINTENANCE, DEGRADED, OUTAGE }

    /** Everything the public status page shows. */
    public record PublicStatus(State overall, Instant generatedAt, List<Component> components, Uptime uptime,
                               List<Notice> active, List<Notice> upcoming, List<Notice> recent) {
    }

    public record Component(String name, State status) {
    }

    /** Percentages are null where there is no data yet. {@code days} is oldest first. */
    public record Uptime(double target, Double last30Days, Double last90Days, Instant monitoringSince, List<Day> days) {
    }

    public record Day(LocalDate date, Double percent, long downMinutes) {
    }

    public record Notice(UUID id, StatusNotice.Kind kind, StatusNotice.Impact impact, String title, String message,
                         Instant startsAt, Instant endsAt, Instant endedAt, boolean excludedFromSla,
                         Instant createdAt, List<NoticeUpdate> updates) {
    }

    public record NoticeUpdate(String message, boolean resolved, Instant createdAt) {
    }

    /** Admin: post an incident (impact required, startsAt defaults to now) or a maintenance (start and end required). */
    public record CreateNoticeRequest(
            @NotNull StatusNotice.Kind kind,
            StatusNotice.Impact impact,
            @NotBlank @Size(max = 140) String title,
            @NotBlank @Size(max = 2000) String message,
            Instant startsAt,
            Instant endsAt) {
    }

    /** Admin: a progress note; {@code resolve} also closes the notice. */
    public record AddUpdateRequest(@NotBlank @Size(max = 2000) String message, boolean resolve) {
    }
}
