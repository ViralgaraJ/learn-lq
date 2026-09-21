package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/** The single row of platform-wide settings (id = 1). */
@Entity
@Table(name = "platform_settings")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PlatformSettings {

    public static final short ID = 1;

    @Id
    @Builder.Default
    private short id = ID;

    @Column(name = "default_videos_per_release", nullable = false)
    @Builder.Default
    private int defaultVideosPerRelease = 2;

    @Column(name = "default_release_interval_days", nullable = false)
    @Builder.Default
    private int defaultReleaseIntervalDays = 7;

    @Column(name = "default_passing_score_pct", nullable = false)
    @Builder.Default
    private int defaultPassingScorePct = 70;

    @Column(name = "completion_threshold_pct", nullable = false)
    @Builder.Default
    private int completionThresholdPct = 95;

    @Column(name = "self_registration_enabled", nullable = false)
    @Builder.Default
    private boolean selfRegistrationEnabled = true;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;
}
