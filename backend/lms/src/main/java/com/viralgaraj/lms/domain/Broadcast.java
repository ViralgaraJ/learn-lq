package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.Audience;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "broadcasts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Broadcast {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** Null = global (shown to every company). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "company_id")
    private Company company;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false, columnDefinition = "text")
    private String message;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Audience audience;

    /** The admin who composed the broadcast; nullable so a user delete doesn't drop history. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sent_by")
    private User sentBy;

    @Column(name = "email_requested", nullable = false)
    @Builder.Default
    private boolean emailRequested = false;

    @Column(name = "email_sent", nullable = false)
    @Builder.Default
    private int emailSent = 0;

    @Column(name = "email_failed", nullable = false)
    @Builder.Default
    private int emailFailed = 0;

    @Column(name = "sent_at", nullable = false, updatable = false)
    private Instant sentAt;

    /** Last edit of the title or message; null when never edited. Earlier versions are in broadcast_revisions. */
    @Column(name = "updated_at")
    private Instant updatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;

    /** Withdrawn: hidden from its readers but kept, with its history. */
    @Column(name = "withdrawn_at")
    private Instant withdrawnAt;

    /** People it reached when sent; null for older ones recorded before this was kept. */
    @Column(name = "recipient_count")
    private Integer recipientCount;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "withdrawn_by")
    private User withdrawnBy;

    public boolean isWithdrawn() {
        return withdrawnAt != null;
    }

    @PrePersist
    void onCreate() {
        if (sentAt == null) {
            sentAt = Instant.now();
        }
    }
}
