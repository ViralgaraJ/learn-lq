package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.SessionLimitMode;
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

    /** Learners may replay lessons they have finished; off = a finished lesson can't be opened again. */
    @Column(name = "allow_rewatch_completed", nullable = false)
    @Builder.Default
    private boolean allowRewatchCompleted = true;

    /** HR may review a lesson again after watching it to the end in review. */
    @Column(name = "hr_allow_rewatch_reviewed", nullable = false)
    @Builder.Default
    private boolean hrAllowRewatchReviewed = true;

    // Device policy (0 = unlimited). Companies and users can override.
    @Column(name = "employee_max_devices", nullable = false)
    @Builder.Default
    private int employeeMaxDevices = 1;

    @Column(name = "hr_max_devices", nullable = false)
    @Builder.Default
    private int hrMaxDevices = 0;

    @Column(name = "admin_max_devices", nullable = false)
    @Builder.Default
    private int adminMaxDevices = 0;

    @Enumerated(EnumType.STRING)
    @Column(name = "session_limit_mode", nullable = false, length = 20)
    @Builder.Default
    private SessionLimitMode sessionLimitMode = SessionLimitMode.SIGN_OUT_OLDEST;

    @Column(name = "session_lifetime_hours", nullable = false)
    @Builder.Default
    private int sessionLifetimeHours = 720;

    /** Daily deadline-email job; null = use DEADLINE_EMAILS_ENABLED. */
    @Column(name = "deadline_emails_enabled")
    private Boolean deadlineEmailsEnabled;

    /** Hour of day (platform timezone) the daily job runs. */
    @Column(name = "deadline_email_hour", nullable = false)
    @Builder.Default
    private short deadlineEmailHour = 8;

    @Column(name = "deadline_emails_last_run")
    private java.time.LocalDate deadlineEmailsLastRun;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;
}
