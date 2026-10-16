package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "companies")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Company {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private String name;

    private String domain;

    @Column(name = "logo_url")
    private String logoUrl;

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private boolean active = true;

    // Device-policy overrides; null = use the platform value.
    @Column(name = "employee_max_devices")
    private Integer employeeMaxDevices;

    @Column(name = "hr_max_devices")
    private Integer hrMaxDevices;

    @Enumerated(EnumType.STRING)
    @Column(name = "session_limit_mode", length = 20)
    private SessionLimitMode sessionLimitMode;

    /** Base employee limit for this company; null = the platform default. Packages add to it. */
    @Column(name = "employee_limit")
    private Integer employeeLimit;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }
}
