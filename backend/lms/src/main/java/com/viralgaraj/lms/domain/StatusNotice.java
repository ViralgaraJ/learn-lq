package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** An incident or a planned maintenance shown on the public status page. */
@Entity
@Table(name = "status_notices")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StatusNotice {

    /** Maintenance announced at least this long before it starts doesn't count against uptime (the SLA). */
    public static final Duration SLA_NOTICE = Duration.ofHours(48);

    public enum Kind { INCIDENT, MAINTENANCE }

    public enum Impact { DEGRADED, OUTAGE }

    @Id
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Kind kind;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private Impact impact;

    @Column(nullable = false, length = 140)
    private String title;

    @Column(nullable = false, length = 2000)
    private String message;

    @Column(name = "starts_at", nullable = false)
    private Instant startsAt;

    @Column(name = "ends_at")
    private Instant endsAt;

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @OneToMany(mappedBy = "notice", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("createdAt ASC")
    @Builder.Default
    private List<StatusNoticeUpdate> updates = new ArrayList<>();

    /** When it stopped: resolved, or (maintenance) its planned end, whichever came first; null while open. */
    public Instant endedAt(Instant now) {
        if (kind == Kind.MAINTENANCE && endsAt != null && !endsAt.isAfter(now)) {
            return resolvedAt != null && resolvedAt.isBefore(endsAt) ? resolvedAt : endsAt;
        }
        return resolvedAt;
    }

    /** Happening now: started and not ended. */
    public boolean isActive(Instant now) {
        return !startsAt.isAfter(now) && endedAt(now) == null;
    }

    /** Maintenance that hasn't started yet (and wasn't called off). */
    public boolean isUpcoming(Instant now) {
        return kind == Kind.MAINTENANCE && startsAt.isAfter(now) && resolvedAt == null;
    }

    /** Announced early enough to be left out of the uptime figures. */
    public boolean isExcludedFromSla() {
        return kind == Kind.MAINTENANCE && createdAt != null && !createdAt.plus(SLA_NOTICE).isAfter(startsAt);
    }
}
