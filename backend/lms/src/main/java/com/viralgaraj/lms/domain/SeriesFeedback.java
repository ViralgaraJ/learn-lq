package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.FeedbackStatus;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/** An employee's feedback on a series they finished, and the admin's reply. */
@Entity
@Table(name = "series_feedback")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SeriesFeedback extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "course_id", nullable = false)
    private Course course;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    /** Overall rating, 1–5. */
    @Column(nullable = false)
    private int rating;

    @Column(name = "content_rating")
    private Integer contentRating;

    @Column(name = "presenter_rating")
    private Integer presenterRating;

    @Column(name = "relevance_rating")
    private Integer relevanceRating;

    @Column(name = "would_recommend")
    private Boolean wouldRecommend;

    @Column(nullable = false, columnDefinition = "text")
    private String comment;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    @Builder.Default
    private FeedbackStatus status = FeedbackStatus.NEW;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(columnDefinition = "text")
    private String reply;

    @Column(name = "replied_at")
    private Instant repliedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "replied_by")
    private User repliedBy;

    /** When the employee first saw the current reply; null means it's unread. */
    @Column(name = "reply_seen_at")
    private Instant replySeenAt;

    /** Last time the employee changed their feedback after sending it. */
    @Column(name = "edited_at")
    private Instant editedAt;
}
