package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.domain.enums.FeedbackStatus;
import com.viralgaraj.lms.dto.FeedbackDtos.AdminFeedback;
import com.viralgaraj.lms.dto.FeedbackDtos.FeedbackInput;
import com.viralgaraj.lms.dto.FeedbackDtos.FeedbackPage;
import com.viralgaraj.lms.dto.FeedbackDtos.FeedbackSummary;
import com.viralgaraj.lms.dto.FeedbackDtos.MyFeedback;
import com.viralgaraj.lms.dto.FeedbackDtos.MyFeedbackOverview;
import com.viralgaraj.lms.dto.FeedbackDtos.ReplyInput;
import com.viralgaraj.lms.dto.FeedbackDtos.SeriesFeedbackState;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.FeedbackService;
import com.viralgaraj.lms.service.FeedbackService.SortBy;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

/**
 * Series feedback. Employees send it once they finish a series and read the replies.
 * Admins see every company's feedback, mark it reviewed and reply; HR can read their own
 * company's feedback (and any reply) but cannot mark or reply to it.
 */
@RestController
@RequestMapping("/feedback")
@RequiredArgsConstructor
public class FeedbackController {

    private final FeedbackService feedbackService;

    // ─── Employee ────────────────────────────────────────────────────────────

    @GetMapping("/mine")
    @PreAuthorize("hasRole('EMPLOYEE')")
    public MyFeedbackOverview mine() {
        return feedbackService.mine(me());
    }

    @GetMapping("/mine/unread")
    @PreAuthorize("hasRole('EMPLOYEE')")
    public Map<String, Long> unread() {
        return Map.of("count", feedbackService.unreadReplies(me()));
    }

    @PostMapping("/mine/seen")
    @PreAuthorize("hasRole('EMPLOYEE')")
    public Map<String, Integer> seen() {
        return Map.of("updated", feedbackService.markRepliesSeen(me()));
    }

    /** Whether the caller can leave feedback on this series, and what they sent. */
    @GetMapping("/series/{slug}")
    @PreAuthorize("hasRole('EMPLOYEE')")
    public SeriesFeedbackState state(@PathVariable String slug) {
        return feedbackService.state(me(), slug);
    }

    /** Send feedback, or change it until an admin has replied. */
    @PutMapping("/series/{slug}")
    @PreAuthorize("hasRole('EMPLOYEE')")
    public MyFeedback submit(@PathVariable String slug, @Valid @RequestBody FeedbackInput input) {
        return feedbackService.submit(me(), slug, input);
    }

    // ─── Admin (HR: read-only, own company) ─────────────────────────────────

    /** The queue. HR is always held to their own company, whatever companyId they send. */
    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN','HR')")
    public FeedbackPage list(@RequestParam(required = false) FeedbackStatus status,
                             @RequestParam(required = false) String series,
                             @RequestParam(required = false) UUID companyId,
                             @RequestParam(required = false) Integer rating,
                             @RequestParam(required = false) String q,
                             @RequestParam(defaultValue = "NEWEST") SortBy sort,
                             @RequestParam(defaultValue = "0") int page,
                             @RequestParam(defaultValue = "20") int size) {
        return feedbackService.list(status, series, SecurityUtils.resolveCompanyScope(companyId), rating, q, sort, page, size);
    }

    /** Totals and ratings: across every company for admins, the caller's company for HR. */
    @GetMapping("/summary")
    @PreAuthorize("hasAnyRole('ADMIN','HR')")
    public FeedbackSummary summary() {
        return feedbackService.summary(SecurityUtils.resolveCompanyScope(null));
    }

    /** NEW feedback waiting for an admin: the sidebar badge. */
    @GetMapping("/new-count")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Long> newCount() {
        return Map.of("count", feedbackService.newCount());
    }

    @PostMapping("/{id}/review")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminFeedback review(@PathVariable UUID id) {
        return feedbackService.markReviewed(id, me());
    }

    @PostMapping("/{id}/unreview")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminFeedback unreview(@PathVariable UUID id) {
        return feedbackService.markNew(id);
    }

    @PutMapping("/{id}/reply")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminFeedback reply(@PathVariable UUID id, @Valid @RequestBody ReplyInput input) {
        return feedbackService.reply(id, me(), input.message());
    }

    private static UUID me() {
        return SecurityUtils.currentPrincipal().userId();
    }
}
