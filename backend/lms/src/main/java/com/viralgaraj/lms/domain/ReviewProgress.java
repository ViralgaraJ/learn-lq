package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * How far an HR user has watched a lesson in review. Separate from {@link VideoProgress}
 * so a review never counts as training; it only decides whether the lesson may be
 * reviewed again when HR rewatching is turned off.
 */
@Entity
@Table(name = "review_progress",
        uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "section_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ReviewProgress {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "section_id", nullable = false)
    private Section section;

    @Column(name = "furthest_position_seconds", nullable = false, precision = 10, scale = 2)
    @Builder.Default
    private BigDecimal furthestPositionSeconds = BigDecimal.ZERO;

    @Column(name = "completed_at")
    private Instant completedAt;

    /** Times this lesson has been started again after it was finished. */
    @Column(name = "rewatch_count", nullable = false)
    @Builder.Default
    private int rewatchCount = 0;

    /** When the latest rewatch started; opening the lesson again soon after continues it. */
    @Column(name = "last_rewatch_at")
    private Instant lastRewatchAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    @PreUpdate
    void touch() {
        this.updatedAt = Instant.now();
    }

    public boolean isCompleted() {
        return completedAt != null;
    }
}
