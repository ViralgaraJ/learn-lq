package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/** Seats a company has on top of its base limit: an approved request, or given by an admin. */
@Entity
@Table(name = "company_seat_grants")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CompanySeatGrant {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "company_id", nullable = false)
    private UUID companyId;

    @Column(name = "package_id")
    private UUID packageId;

    @Column(name = "package_name", nullable = false, length = 80)
    private String packageName;

    @Column(nullable = false)
    private int seats;

    @Column(name = "request_id")
    private UUID requestId;

    @Column(length = 1000)
    private String note;

    @Column(name = "granted_by")
    private UUID grantedBy;

    @Column(name = "granted_by_name", nullable = false, length = 200)
    private String grantedByName;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }
}
