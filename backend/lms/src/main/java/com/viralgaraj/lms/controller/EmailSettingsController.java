package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailLogPage;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailOverview;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailSettingsResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.PreviewRequest;
import com.viralgaraj.lms.dto.EmailSettingsDtos.PreviewResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.RunSummary;
import com.viralgaraj.lms.dto.EmailSettingsDtos.TestEmailResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.UpdateEmailSettingsRequest;
import com.viralgaraj.lms.service.DeadlineEmailService;
import com.viralgaraj.lms.service.EmailActivityService;
import com.viralgaraj.lms.service.EmailSettingsService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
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

    /** Sends the sample email to the caller's own address. */
    @PostMapping("/test")
    public TestEmailResponse test(@RequestParam(required = false) UUID companyId,
                                  @Valid @RequestBody PreviewRequest req) {
        return settingsService.sendTest(companyId, req);
    }

    /** Run the daily job now (admin only). {@code dryRun=true} sends nothing and records nothing. */
    @PostMapping("/run")
    public RunSummary run(@RequestParam(defaultValue = "true") boolean dryRun,
                          @RequestParam(required = false) UUID companyId) {
        return deadlineEmailService.run(LocalDate.now(ZoneId.of(timezone)), dryRun, companyId);
    }
}
