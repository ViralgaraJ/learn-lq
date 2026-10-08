package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.dto.AlertDtos.AlertPage;
import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
import com.viralgaraj.lms.dto.AlertDtos.AlertSummary;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.dto.BroadcastDtos.CreateBroadcastRequest;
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

    @GetMapping("/broadcasts")
    public List<BroadcastResponse> listBroadcasts(@RequestParam(required = false) UUID companyId) {
        return notificationService.listBroadcasts(companyId);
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

    @PutMapping("/broadcasts/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public BroadcastResponse update(@PathVariable UUID id, @Valid @RequestBody CreateBroadcastRequest req) {
        return notificationService.updateBroadcast(id, req.title(), req.message(), req.audience());
    }

    /** Admin: whether the server can send email (so the composer can offer the option). */
    @GetMapping("/broadcasts/email-enabled")
    @PreAuthorize("hasRole('ADMIN')")
    public boolean emailEnabled() {
        return notificationService.emailEnabled();
    }

    @DeleteMapping("/broadcasts/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        notificationService.deleteBroadcast(id);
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
