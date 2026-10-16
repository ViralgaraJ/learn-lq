package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.SeatRequestStatus;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/** HR asking for a seat package; an admin approves (adding a grant) or rejects it. */
@Entity
@Table(name = "seat_requests")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SeatRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @Column(name = "package_id")
    private UUID packageId;

    /** Copied from the package, so the request reads the same if the package changes. */
    @Column(name = "package_name", nullable = false, length = 80)
    private String packageName;

    @Column(nullable = false)
    private int seats;

    @Column(name = "price_label", length = 60)
    private String priceLabel;

    @Column(length = 1000)
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    @Builder.Default
    private SeatRequestStatus status = SeatRequestStatus.PENDING;

    @Column(name = "requested_by")
    private UUID requestedBy;

    @Column(name = "requested_by_name", nullable = false, length = 200)
    private String requestedByName;

    @Column(name = "decided_by")
    private UUID decidedBy;

    @Column(name = "decided_by_name", length = 200)
    private String decidedByName;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "decision_note", length = 1000)
    private String decisionNote;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }
}
