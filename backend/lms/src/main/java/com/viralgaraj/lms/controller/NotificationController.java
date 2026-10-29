package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.dto.AlertDtos.AlertPage;
import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
import com.viralgaraj.lms.dto.AlertDtos.AlertSummary;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.dto.BroadcastDtos.CreateBroadcastRequest;
import com.viralgaraj.lms.dto.BroadcastDtos.MarkReadRequest;
import com.viralgaraj.lms.dto.BroadcastDtos.RevisionResponse;
import com.viralgaraj.lms.dto.BroadcastDtos.UpdateBroadcastRequest;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.service.AlertNotificationService;
import com.viralgaraj.lms.service.NotificationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;
    private final AlertNotificationService alertNotificationService;

    /** The caller's announcement feed. */
    @GetMapping("/broadcasts")
    public List<BroadcastResponse> listBroadcasts(@RequestParam(required = false) UUID companyId) {
        return notificationService.listBroadcasts(companyId);
    }

    /** HR: every announcement sent to their company; admin: all (or one company's). With reach and seen counts. */
    @GetMapping("/broadcasts/sent")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public List<BroadcastResponse> listSent(@RequestParam(required = false) UUID companyId) {
        return notificationService.listSent(companyId);
    }

    /** Earlier versions of an announcement. */
    @GetMapping("/broadcasts/{id}/revisions")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public List<RevisionResponse> revisions(@PathVariable UUID id) {
        return notificationService.revisions(id);
    }

    /** The caller has opened these announcements. */
    @PostMapping("/broadcasts/read")
    public ResponseEntity<Void> markRead(@Valid @RequestBody MarkReadRequest req) {
        notificationService.markRead(req.ids());
        return ResponseEntity.noContent().build();
    }

    /**
     * Deadline alerts (overdue / about-to-overdue lessons) for the caller:
     * an employee gets their own; HR gets their whole company; admin gets all.
     */
    /** Most urgent first; HR / admin lists are capped (see {@link #alertPage}). */
    @GetMapping("/alerts")
    public List<AlertResponse> alerts(@RequestParam(required = false) UUID companyId,
                                      @RequestParam(required = false) Integer limit) {
        return alertNotificationService.alertPage(companyId, limit).items();
    }

    /** The most urgent alerts plus totals for all of them: what large-company views page through. */
    @GetMapping("/alerts/page")
    public AlertPage alertPage(@RequestParam(required = false) UUID companyId,
                               @RequestParam(required = false) Integer limit) {
        return alertNotificationService.alertPage(companyId, limit);
    }

    /**
     * HR / admin: overdue and due-soon totals with the worst departments (HR) or companies
     * (admin), so the notification bell shows a daily summary instead of one item per lesson.
     */
    @GetMapping("/alerts/summary")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public AlertSummary alertSummary(@RequestParam(required = false) UUID companyId) {
        return alertNotificationService.summary(companyId);
    }

    /** Admin: how many active accounts a broadcast to this audience/company would reach. */
    @GetMapping("/broadcasts/reach")
    @PreAuthorize("hasRole('ADMIN')")
    public int reach(@RequestParam Audience audience, @RequestParam(required = false) UUID companyId) {
        return notificationService.reach(audience, companyId);
    }

    /** HR (their company's) or admin: reword an announcement. */
    @PutMapping("/broadcasts/{id}")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public BroadcastResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateBroadcastRequest req) {
        return notificationService.updateBroadcast(id, req.title(), req.message(), req.audience());
    }

    /** Admin: whether the server can send email (so the composer can offer the option). */
    @GetMapping("/broadcasts/email-enabled")
    @PreAuthorize("hasRole('ADMIN')")
    public boolean emailEnabled() {
        return notificationService.emailEnabled();
    }

    /** HR (their company's) or admin: withdraw an announcement. It's hidden from readers, never deleted. */
    @DeleteMapping("/broadcasts/{id}")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        notificationService.withdrawBroadcast(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/broadcasts")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public BroadcastResponse create(@Valid @RequestBody CreateBroadcastRequest req,
                                    @RequestParam(required = false) UUID companyId,
                                    @AuthenticationPrincipal AuthPrincipal principal) {
        return notificationService.createBroadcast(req.title(), req.message(), req.audience(),
                principal != null ? principal.userId() : null, companyId, Boolean.TRUE.equals(req.sendEmail()));
    }
}
