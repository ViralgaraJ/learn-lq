package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.ContentStatus;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Per-user, per-lesson video progress. {@code furthestPositionSeconds} is the
 * monotonic "furthest watched" anchor (server raises only) that powers
 * no-forward-seek and server-derived completion.
 */
@Entity
@Table(name = "video_progress",
        uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "section_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VideoProgress {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "section_id", nullable = false)
    private Section section;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private ContentStatus status = ContentStatus.PENDING;

    @Column(name = "furthest_position_seconds", nullable = false, precision = 10, scale = 2)
    @Builder.Default
    private BigDecimal furthestPositionSeconds = BigDecimal.ZERO;

    @Column(name = "last_position_seconds", nullable = false, precision = 10, scale = 2)
    @Builder.Default
    private BigDecimal lastPositionSeconds = BigDecimal.ZERO;

    @Column(name = "watch_percentage", nullable = false, precision = 5, scale = 2)
    @Builder.Default
    private BigDecimal watchPercentage = BigDecimal.ZERO;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    @PreUpdate
    void touch() {
        this.updatedAt = Instant.now();
    }

    public boolean isCompleted() {
        return status == ContentStatus.COMPLETED;
    }
}
