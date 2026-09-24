package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/** One email the platform sent, is sending, or deliberately didn't send. See V19__email_outbox.sql. */
@Entity
@Table(name = "email_outbox")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailOutbox {

    public enum Status { QUEUED, SENDING, SENT, FAILED, SUPPRESSED }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 40)
    private String kind;

    @Column(nullable = false)
    private String recipient;

    @Column(name = "user_id")
    private UUID userId;

    @Column(nullable = false, length = 500)
    private String subject;

    @Column(columnDefinition = "text")
    private String html;

    /** Carries a one-time link: the body is erased once final and it can't be resent. */
    @Column(nullable = false)
    private boolean sensitive;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(name = "suppress_reason", length = 120)
    private String suppressReason;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "next_attempt_at", nullable = false)
    private Instant nextAttemptAt;

    @Column(name = "last_error", length = 1000)
    private String lastError;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "sent_at")
    private Instant sentAt;
}
