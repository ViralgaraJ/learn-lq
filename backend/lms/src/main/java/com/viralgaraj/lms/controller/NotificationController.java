package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.dto.BroadcastDtos.CreateBroadcastRequest;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.service.AlertNotificationService;
import com.viralgaraj.lms.service.NotificationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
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
    @GetMapping("/alerts")
    public List<AlertResponse> alerts(@RequestParam(required = false) UUID companyId) {
        return alertNotificationService.alertsForCurrentUser(companyId);
    }

    @PostMapping("/broadcasts")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public BroadcastResponse create(@Valid @RequestBody CreateBroadcastRequest req,
                                    @RequestParam(required = false) UUID companyId,
                                    @AuthenticationPrincipal AuthPrincipal principal) {
        return notificationService.createBroadcast(req.title(), req.message(), req.audience(),
                principal != null ? principal.userId() : null, companyId);
    }
}
