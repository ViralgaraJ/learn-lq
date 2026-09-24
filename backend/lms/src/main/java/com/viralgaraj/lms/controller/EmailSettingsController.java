package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailLogPage;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailOverview;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailSettingsResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.OutboxPage;
import com.viralgaraj.lms.dto.EmailSettingsDtos.PreviewRequest;
import com.viralgaraj.lms.dto.EmailSettingsDtos.PreviewResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.RunSummary;
import com.viralgaraj.lms.dto.EmailSettingsDtos.UpdateEmailSettingsRequest;
import com.viralgaraj.lms.dto.EmailSettingsDtos.UpdateScheduleRequest;
import com.viralgaraj.lms.service.DeadlineJobSettings;
import com.viralgaraj.lms.service.DeadlineEmailService;
import com.viralgaraj.lms.service.EmailActivityService;
import com.viralgaraj.lms.service.EmailOutboxService;
import com.viralgaraj.lms.service.EmailSettingsService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * Automatic deadline-email settings. Admin only: {@code companyId} picks which
 * company's settings to read or change.
 */
@RestController
@RequestMapping("/email-settings")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class EmailSettingsController {

    private final EmailSettingsService settingsService;
    private final DeadlineEmailService deadlineEmailService;
    private final EmailActivityService activityService;
    private final DeadlineJobSettings jobSettings;
    private final EmailOutboxService outboxService;

    @Value("${app.notifications.timezone:Asia/Colombo}")
    private String timezone;

    /** Scheduler / SMTP status, volumes, and every company's automation state. */
    @GetMapping("/overview")
    public EmailOverview overview() {
        return activityService.overview();
    }

    /** Sent-email audit trail, newest first. */
    @GetMapping("/log")
    public EmailLogPage log(@RequestParam(required = false) UUID companyId,
                            @RequestParam(required = false) String type,
                            @RequestParam(defaultValue = "0") int page,
                            @RequestParam(defaultValue = "20") int size) {
        return activityService.log(companyId, type, page, size);
    }

    @GetMapping
    public EmailSettingsResponse get(@RequestParam(required = false) UUID companyId) {
        return settingsService.get(companyId);
    }

    @PutMapping
    public EmailSettingsResponse update(@RequestParam(required = false) UUID companyId,
                                        @Valid @RequestBody UpdateEmailSettingsRequest req) {
        return settingsService.update(companyId, req);
    }

    @PostMapping("/preview")
    public PreviewResponse preview(@RequestParam(required = false) UUID companyId,
                                   @Valid @RequestBody PreviewRequest req) {
        return settingsService.preview(companyId, req);
    }

    /** Switch the daily job on/off and set the hour it runs. */
    @PutMapping("/schedule")
    public EmailOverview schedule(@Valid @RequestBody UpdateScheduleRequest req) {
        jobSettings.update(req.enabled(), req.hour());
        return activityService.overview();
    }

    /** Every email the platform sent, is sending, or deliberately didn't send. */
    @GetMapping("/outbox")
    public OutboxPage outbox(@RequestParam(required = false) String status,
                             @RequestParam(required = false) String q,
                             @RequestParam(defaultValue = "0") int page,
                             @RequestParam(defaultValue = "20") int size) {
        return activityService.outbox(status, q, page, size);
    }

    /** Queue a fresh copy of a finished email. Emails with one-time links can't be resent. */
    @PostMapping("/outbox/{id}/resend")
    public ResponseEntity<Void> resend(@PathVariable UUID id) {
        outboxService.resend(id);
        return ResponseEntity.noContent().build();
    }

    /** Run the daily job now (admin only). {@code dryRun=true} sends nothing and records nothing. */
    @PostMapping("/run")
    public RunSummary run(@RequestParam(defaultValue = "true") boolean dryRun,
                          @RequestParam(required = false) UUID companyId) {
        return deadlineEmailService.run(LocalDate.now(ZoneId.of(timezone)), dryRun, companyId);
    }
}
