package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.SeriesFeedback;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.FeedbackStatus;
import com.viralgaraj.lms.dto.FeedbackDtos;
import com.viralgaraj.lms.dto.FeedbackDtos.AdminFeedback;
import com.viralgaraj.lms.dto.FeedbackDtos.FeedbackInput;
import com.viralgaraj.lms.dto.FeedbackDtos.FeedbackPage;
import com.viralgaraj.lms.dto.FeedbackDtos.FeedbackSummary;
import com.viralgaraj.lms.dto.FeedbackDtos.MyFeedback;
import com.viralgaraj.lms.dto.FeedbackDtos.MyFeedbackOverview;
import com.viralgaraj.lms.dto.FeedbackDtos.SeriesRef;
import com.viralgaraj.lms.dto.FeedbackDtos.SeriesFeedbackState;
import com.viralgaraj.lms.dto.FeedbackDtos.SeriesStat;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.SeriesFeedbackRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.service.ProgressCalculationService.CourseProgressView;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Series feedback. An employee can send it once they have finished every lesson in a
 * series (watched, and any quiz passed: the same rule as the progress views), and change
 * it until an admin replies. Admins see every company's queue, mark items reviewed and
 * reply; HR reads their own company's feedback only. The employee is emailed when the
 * first reply arrives.
 */
@Service
@RequiredArgsConstructor
public class FeedbackService {

    static final int MAX_PAGE_SIZE = 100;

    private final SeriesFeedbackRepository feedbackRepository;
    private final CourseRepository courseRepository;
    private final UserRepository userRepository;
    private final ProgressCalculationService progressCalculationService;
    private final EmailService emailService;

    // ─── Employee ────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public SeriesFeedbackState state(UUID userId, String slug) {
        User user = user(userId);
        Course course = course(slug);
        CourseProgressView progress = progress(user, course);
        MyFeedback mine = feedbackRepository.findByCourse_IdAndUser_Id(course.getId(), userId)
                .map(MyFeedback::from).orElse(null);
        return new SeriesFeedbackState(course.getSlug(), isComplete(progress), progress.completed(), progress.total(), mine);
    }

    @Transactional
    public MyFeedback submit(UUID userId, String slug, FeedbackInput input) {
        User user = user(userId);
        Course course = course(slug);
        if (!isComplete(progress(user, course))) {
            throw new BadRequestException("Finish every lesson in this series to leave feedback.");
        }
        String comment = input.comment().trim();
        if (comment.length() < FeedbackDtos.MIN_COMMENT) {
            throw new BadRequestException("Please write at least " + FeedbackDtos.MIN_COMMENT + " characters.");
        }
        SeriesFeedback f = feedbackRepository.findByCourse_IdAndUser_Id(course.getId(), userId).orElse(null);
        if (f == null) {
            f = SeriesFeedback.builder().course(course).user(user).company(user.getCompany()).build();
        } else if (f.getReply() != null) {
            throw new ConflictException("An admin has already replied to this feedback, so it can't be changed.");
        } else {
            // Back to the top of the admin's queue: what they reviewed has changed.
            f.setEditedAt(Instant.now());
            f.setStatus(FeedbackStatus.NEW);
            f.setReviewedAt(null);
            f.setReviewedBy(null);
        }
        f.setRating(input.rating());
        f.setContentRating(input.contentRating());
        f.setPresenterRating(input.presenterRating());
        f.setRelevanceRating(input.relevanceRating());
        f.setWouldRecommend(input.wouldRecommend());
        f.setComment(comment);
        return MyFeedback.from(feedbackRepository.save(f));
    }

    /** What the employee sent (newest first), and the series they finished but haven't reviewed yet. */
    @Transactional(readOnly = true)
    public MyFeedbackOverview mine(UUID userId) {
        User user = user(userId);
        List<MyFeedback> items = feedbackRepository.findByUser_IdOrderByCreatedAtDesc(userId).stream()
                .map(MyFeedback::from).toList();
        java.util.Set<String> sent = items.stream().map(f -> f.series().slug())
                .collect(java.util.stream.Collectors.toSet());
        List<Course> courses = courseRepository.findAllByOrderByPhaseAsc().stream().filter(Course::isPublished).toList();
        Map<String, Course> bySlug = new HashMap<>();
        courses.forEach(c -> bySlug.put(c.getSlug(), c));
        List<SeriesRef> awaiting = progressCalculationService.summarize(user, courses, LocalDate.now()).perCourse().stream()
                .filter(FeedbackService::isComplete)
                .filter(p -> !sent.contains(p.courseSlug()))
                .map(p -> SeriesRef.of(bySlug.get(p.courseSlug())))
                .toList();
        long unread = items.stream().filter(MyFeedback::replyUnread).count();
        return new MyFeedbackOverview(items, awaiting, unread);
    }

    @Transactional(readOnly = true)
    public long unreadReplies(UUID userId) {
        return feedbackRepository.countUnreadReplies(userId);
    }

    /** The employee opened their feedback: every reply so far counts as read. */
    @Transactional
    public int markRepliesSeen(UUID userId) {
        return feedbackRepository.markRepliesSeen(userId, Instant.now());
    }

    // ─── Admin ───────────────────────────────────────────────────────────────

    public enum SortBy { NEWEST, OLDEST, LOWEST, HIGHEST }

    @Transactional(readOnly = true)
    public FeedbackPage list(FeedbackStatus status, String seriesSlug, UUID companyId, Integer rating, String q,
                             SortBy sort, int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        Specification<SeriesFeedback> spec = (root, query, cb) -> {
            if (Long.class != query.getResultType() && long.class != query.getResultType()) {
                // Avoid an N+1 when mapping rows (not for the count query).
                root.fetch("course", JoinType.INNER);
                root.fetch("company", JoinType.INNER);
                root.fetch("user", JoinType.INNER).fetch("department", JoinType.LEFT);
                root.fetch("repliedBy", JoinType.LEFT);
                root.fetch("reviewedBy", JoinType.LEFT);
            }
            List<Predicate> where = new ArrayList<>();
            if (status != null) {
                where.add(cb.equal(root.get("status"), status));
            }
            if (seriesSlug != null && !seriesSlug.isBlank()) {
                where.add(cb.equal(root.get("course").get("slug"), seriesSlug));
            }
            if (companyId != null) {
                where.add(cb.equal(root.get("company").get("id"), companyId));
            }
            if (rating != null) {
                where.add(cb.equal(root.get("rating"), rating));
            }
            if (q != null && !q.isBlank()) {
                String like = "%" + q.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\")
                        .replace("%", "\\%").replace("_", "\\_") + "%";
                where.add(cb.or(
                        cb.like(cb.lower(root.get("user").get("fullName")), like, '\\'),
                        cb.like(cb.lower(root.get("user").get("email")), like, '\\'),
                        cb.like(cb.lower(root.get("comment")), like, '\\')));
            }
            return cb.and(where.toArray(Predicate[]::new));
        };
        Sort order = switch (sort == null ? SortBy.NEWEST : sort) {
            case NEWEST -> Sort.by(Sort.Direction.DESC, "createdAt");
            case OLDEST -> Sort.by(Sort.Direction.ASC, "createdAt");
            case LOWEST -> Sort.by(Sort.Order.asc("rating"), Sort.Order.desc("createdAt"));
            case HIGHEST -> Sort.by(Sort.Order.desc("rating"), Sort.Order.desc("createdAt"));
        };
        Page<SeriesFeedback> result = feedbackRepository.findAll(spec, PageRequest.of(Math.max(page, 0), safeSize, order));
        return new FeedbackPage(result.getContent().stream().map(AdminFeedback::from).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements());
    }

    /** Totals and ratings for one company, or across every company when {@code companyId} is null. */
    @Transactional(readOnly = true)
    public FeedbackSummary summary(UUID companyId) {
        boolean all = companyId == null;
        Map<FeedbackStatus, Long> byStatus = new HashMap<>();
        for (Object[] row : all ? feedbackRepository.countByStatusAll() : feedbackRepository.countByStatusForCompany(companyId)) {
            byStatus.put((FeedbackStatus) row[0], (Long) row[1]);
        }
        long total = byStatus.values().stream().mapToLong(Long::longValue).sum();

        long[] distribution = new long[5];
        for (Object[] row : all ? feedbackRepository.ratingDistribution() : feedbackRepository.ratingDistributionForCompany(companyId)) {
            int r = ((Number) row[0]).intValue();
            if (r >= 1 && r <= 5) {
                distribution[r - 1] = (Long) row[1];
            }
        }

        Double average = null;
        Integer recommendPercent = null;
        List<Object[]> overall = all ? feedbackRepository.overall() : feedbackRepository.overallForCompany(companyId);
        if (!overall.isEmpty() && overall.get(0)[0] != null) {
            Object[] o = overall.get(0);
            average = round1(((Number) o[0]).doubleValue());
            long yes = o[1] == null ? 0 : ((Number) o[1]).longValue();
            long answered = o[2] == null ? 0 : ((Number) o[2]).longValue();
            recommendPercent = answered == 0 ? null : (int) Math.round(yes * 100.0 / answered);
        }

        Map<UUID, Object[]> perCourse = new HashMap<>();
        for (Object[] row : all ? feedbackRepository.statsByCourse() : feedbackRepository.statsByCourseForCompany(companyId)) {
            perCourse.put((UUID) row[0], row);
        }
        // HR's series filter (H4): drafts aren't live for their employees, so list only published
        // series, plus any that was unpublished after this company left feedback on it.
        List<SeriesStat> series = courseRepository.findAllByOrderByPhaseAsc().stream()
                .filter(c -> all || c.isPublished() || perCourse.containsKey(c.getId()))
                .map(c -> {
                    Object[] row = perCourse.get(c.getId());
                    return row == null
                            ? new SeriesStat(c.getSlug(), c.getTitle(), c.getPhase(), 0, null, 0)
                            : new SeriesStat(c.getSlug(), c.getTitle(), c.getPhase(), (Long) row[1],
                                    round1(((Number) row[2]).doubleValue()), ((Number) row[3]).longValue());
                })
                .toList();

        return new FeedbackSummary(total, byStatus.getOrDefault(FeedbackStatus.NEW, 0L),
                byStatus.getOrDefault(FeedbackStatus.REVIEWED, 0L), byStatus.getOrDefault(FeedbackStatus.REPLIED, 0L),
                average, recommendPercent, distribution, series);
    }

    @Transactional(readOnly = true)
    public long newCount() {
        return feedbackRepository.countByStatus(FeedbackStatus.NEW);
    }

    /** Marks NEW feedback as read by an admin (replied feedback stays REPLIED). */
    @Transactional
    public AdminFeedback markReviewed(UUID id, UUID adminId) {
        SeriesFeedback f = find(id);
        if (f.getStatus() == FeedbackStatus.NEW) {
            f.setStatus(FeedbackStatus.REVIEWED);
            f.setReviewedAt(Instant.now());
            f.setReviewedBy(user(adminId));
        }
        return AdminFeedback.from(f);
    }

    /** Puts reviewed feedback back in the NEW queue (e.g. to deal with later). */
    @Transactional
    public AdminFeedback markNew(UUID id) {
        SeriesFeedback f = find(id);
        if (f.getStatus() == FeedbackStatus.REVIEWED) {
            f.setStatus(FeedbackStatus.NEW);
            f.setReviewedAt(null);
            f.setReviewedBy(null);
        }
        return AdminFeedback.from(f);
    }

    /**
     * Replies to (or edits the reply to) a feedback. The employee is emailed for the first
     * reply; an edited reply shows as unread again but isn't emailed a second time.
     */
    @Transactional
    public AdminFeedback reply(UUID id, UUID adminId, String message) {
        String text = message == null ? "" : message.trim();
        if (text.isEmpty()) {
            throw new BadRequestException("Write a reply first.");
        }
        SeriesFeedback f = find(id);
        User admin = user(adminId);
        boolean first = f.getReply() == null;
        Instant now = Instant.now();
        f.setReply(text);
        f.setRepliedAt(now);
        f.setRepliedBy(admin);
        f.setReplySeenAt(null);
        f.setStatus(FeedbackStatus.REPLIED);
        if (f.getReviewedAt() == null) {
            f.setReviewedAt(now);
            f.setReviewedBy(admin);
        }
        if (first) {
            EmailTemplates.Rendered mail = EmailTemplates.feedbackReply(f.getUser().getFullName(),
                    f.getCourse().getTitle(), text, admin.getFullName(),
                    emailService.frontendUrl() + "/dashboard/employee/feedback");
            emailService.queue(f.getUser().getEmail(), mail.subject(), mail.html(), "feedback reply");
        }
        return AdminFeedback.from(f);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private CourseProgressView progress(User user, Course course) {
        return progressCalculationService.summarize(user, List.of(course), LocalDate.now()).perCourse().stream()
                .findFirst()
                // Not in this employee's company curriculum: treat as not found.
                .orElseThrow(() -> ResourceNotFoundException.of("Series", course.getSlug()));
    }

    static boolean isComplete(CourseProgressView p) {
        return p.total() > 0 && p.completed() == p.total();
    }

    private SeriesFeedback find(UUID id) {
        return feedbackRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Feedback", id));
    }

    private Course course(String slug) {
        return courseRepository.findBySlug(slug).orElseThrow(() -> ResourceNotFoundException.of("Series", slug));
    }

    private User user(UUID id) {
        return userRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }

    private static Double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }
}
