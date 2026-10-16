package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.SeriesFeedback;
import com.viralgaraj.lms.domain.User;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

/** Series feedback: employees send it once they finish a series; only admins review and reply. */
public final class FeedbackDtos {

    private FeedbackDtos() {
    }

    public static final int MIN_COMMENT = 10;
    public static final int MAX_COMMENT = 2000;
    public static final int MAX_REPLY = 4000;

    /** What an employee sends. Aspect ratings and the recommendation are optional. */
    public record FeedbackInput(
            @Min(1) @Max(5) int rating,
            @Min(1) @Max(5) Integer contentRating,
            @Min(1) @Max(5) Integer presenterRating,
            @Min(1) @Max(5) Integer relevanceRating,
            Boolean wouldRecommend,
            @NotBlank @Size(min = MIN_COMMENT, max = MAX_COMMENT) String comment) {
    }

    public record ReplyInput(@NotBlank @Size(max = MAX_REPLY) String message) {
    }

    /** Ratings shared by the employee and admin views. */
    public record Ratings(int overall, Integer content, Integer presenter, Integer relevance, Boolean wouldRecommend) {
        static Ratings of(SeriesFeedback f) {
            return new Ratings(f.getRating(), f.getContentRating(), f.getPresenterRating(), f.getRelevanceRating(),
                    f.getWouldRecommend());
        }
    }

    public record SeriesRef(String slug, String title, int phase) {
        static SeriesRef of(SeriesFeedback f) {
            return of(f.getCourse());
        }

        public static SeriesRef of(com.viralgaraj.lms.domain.Course c) {
            return new SeriesRef(c.getSlug(), c.getTitle(), c.getPhase());
        }
    }

    /** The employee's own feedback and the admin's reply. */
    public record MyFeedback(
            String id,
            SeriesRef series,
            Ratings ratings,
            String comment,
            String status,
            Instant createdAt,
            Instant editedAt,
            String reply,
            Instant repliedAt,
            String repliedByName,
            boolean replyUnread,
            /** False once an admin has replied. */
            boolean editable) {

        public static MyFeedback from(SeriesFeedback f) {
            boolean replied = f.getReply() != null;
            return new MyFeedback(f.getId().toString(), SeriesRef.of(f), Ratings.of(f), f.getComment(),
                    f.getStatus().name(), f.getCreatedAt(), f.getEditedAt(), f.getReply(), f.getRepliedAt(),
                    nameOf(f.getRepliedBy()), replied && f.getReplySeenAt() == null, !replied);
        }
    }

    /** Whether the employee can leave feedback on a series yet, and what they sent. */
    public record SeriesFeedbackState(
            String seriesSlug,
            boolean eligible,
            int completedLessons,
            int totalLessons,
            MyFeedback feedback) {
    }

    /** The employee's feedback page: what they sent, and finished series still waiting for feedback. */
    public record MyFeedbackOverview(List<MyFeedback> items, List<SeriesRef> awaiting, long unreadReplies) {
    }

    public record Employee(String id, String name, String email, String avatarUrl, String companyId,
                           String companyName, String department) {
    }

    /** One feedback in the admin queue. */
    public record AdminFeedback(
            String id,
            SeriesRef series,
            Employee employee,
            Ratings ratings,
            String comment,
            String status,
            Instant createdAt,
            Instant editedAt,
            Instant reviewedAt,
            String reviewedByName,
            String reply,
            Instant repliedAt,
            String repliedByName,
            /** When the employee opened the reply; null while unread. */
            Instant replySeenAt) {

        public static AdminFeedback from(SeriesFeedback f) {
            User u = f.getUser();
            Employee e = new Employee(u.getId().toString(), u.getFullName(), u.getEmail(), u.getAvatarUrl(),
                    f.getCompany().getId().toString(), f.getCompany().getName(),
                    u.getDepartment() != null ? u.getDepartment().getName() : null);
            return new AdminFeedback(f.getId().toString(), SeriesRef.of(f), e, Ratings.of(f), f.getComment(),
                    f.getStatus().name(), f.getCreatedAt(), f.getEditedAt(), f.getReviewedAt(),
                    nameOf(f.getReviewedBy()), f.getReply(), f.getRepliedAt(), nameOf(f.getRepliedBy()),
                    f.getReplySeenAt());
        }
    }

    public record FeedbackPage(List<AdminFeedback> items, int page, int size, long total) {
    }

    public record SeriesStat(String slug, String title, int phase, long count, Double averageRating, long newCount) {
    }

    /** Queue totals and ratings across all feedback. */
    public record FeedbackSummary(
            long total,
            long newCount,
            long reviewedCount,
            long repliedCount,
            Double averageRating,
            /** Share who would recommend, of those who answered; null when nobody has. */
            Integer recommendPercent,
            /** Count per overall rating, index 0 = 1 star … index 4 = 5 stars. */
            long[] distribution,
            List<SeriesStat> series) {
    }

    private static String nameOf(User u) {
        return u == null ? null : u.getFullName();
    }
}
