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

    /** Times an employee may watch a finished lesson again: null = no limit, 0 = never. */
    @Column(name = "employee_rewatch_limit")
    private Integer employeeRewatchLimit;

    /** Times HR may watch a lesson again after reviewing it to the end: null = no limit, 0 = never. */
    @Column(name = "hr_rewatch_limit")
    private Integer hrRewatchLimit;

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

    /** Employees (active + invited) a company's HR may have before buying a package. */
    @Column(name = "default_employee_limit", nullable = false)
    @Builder.Default
    private int defaultEmployeeLimit = 100;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;
}
