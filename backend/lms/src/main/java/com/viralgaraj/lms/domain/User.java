package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Email is globally unique (case-insensitive) across all companies — see
 * {@code users_email_ci_key} in V7__global_email_uniqueness.sql. Login
 * resolves a user from email alone, with no company-selection step.
 */
@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @Column(nullable = false)
    private String email;

    /** Set while an email-change confirmation link is outstanding; see AuthService#requestEmailChange. */
    @Column(name = "pending_email")
    private String pendingEmail;

    @Column(name = "full_name", nullable = false)
    private String fullName;

    @Column(name = "avatar_url")
    private String avatarUrl;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private Role role = Role.EMPLOYEE;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private UserStatus status = UserStatus.PENDING;

    @Column(name = "password_hash")
    private String passwordHash;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "department_id")
    private Department department;

    @Column(name = "joined_at", nullable = false)
    private LocalDate joinedAt;

    /** True for a self-registered request that an admin/HR has not approved or rejected yet. */
    @Column(name = "awaiting_approval", nullable = false)
    @Builder.Default
    private boolean awaitingApproval = false;

    /** Never email this person (demo / test accounts). Set by an admin. */
    @Column(name = "email_suppressed", nullable = false)
    @Builder.Default
    private boolean emailSuppressed = false;

    /** Per-user device limit exception; null = use the company/platform policy. */
    @Column(name = "max_devices_override")
    private Integer maxDevicesOverride;

    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    /** Admin two-factor secret, AES-GCM encrypted (see MfaCrypto); null = not set up. */
    @Column(name = "mfa_secret_enc")
    private String mfaSecretEnc;

    @Column(name = "mfa_enabled_at")
    private Instant mfaEnabledAt;

    /** Last accepted TOTP time-step, so a code can't be used twice. */
    @Column(name = "mfa_last_step")
    private Long mfaLastStep;
}
