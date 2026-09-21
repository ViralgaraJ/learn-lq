package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** A deadline email that was delivered; the dedupe ledger for the daily job. */
@Entity
@Table(name = "email_notification_log")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailNotificationLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** REMINDER, OVERDUE_EMPLOYEE or OVERDUE_HR. */
    @Column(nullable = false, length = 30)
    private String type;

    @Column(name = "company_id", nullable = false)
    private UUID companyId;

    /** The employee the email is about (not necessarily the recipient). */
    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private String recipient;

    @Column(name = "course_slug", nullable = false)
    private String courseSlug;

    @Column(name = "section_position", nullable = false)
    private int sectionPosition;

    @Column(nullable = false)
    private LocalDate deadline;

    @Column(name = "sent_at", nullable = false)
    @Builder.Default
    private Instant sentAt = Instant.now();
}
