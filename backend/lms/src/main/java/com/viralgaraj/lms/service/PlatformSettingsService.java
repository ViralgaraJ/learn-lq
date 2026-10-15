package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.dto.SettingsDtos.PlatformSettingsResponse;
import com.viralgaraj.lms.dto.SettingsDtos.SystemStatus;
import com.viralgaraj.lms.dto.SettingsDtos.UpdatePlatformSettingsRequest;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.storage.StorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.lang.management.ManagementFactory;
import java.time.Instant;
import java.util.UUID;

/** Runtime-editable platform settings, plus a read-only system status. */
@Service
@RequiredArgsConstructor
public class PlatformSettingsService {

    private final PlatformSettingsRepository repository;
    private final UserRepository userRepository;
    private final CompanyRepository companyRepository;
    private final CourseRepository courseRepository;
    private final StorageService storageService;
    private final EmailService emailService;

    @Value("${app.notifications.deadline-emails-enabled:false}")
    private boolean deadlineJobEnabled;

    @Value("${app.notifications.timezone:Asia/Colombo}")
    private String timezone;

    /** Saved settings, or the built-in defaults if the row is somehow missing. */
    @Transactional(readOnly = true)
    public PlatformSettings current() {
        return repository.findById(PlatformSettings.ID).orElseGet(() -> PlatformSettings.builder().build());
    }

    @Transactional(readOnly = true)
    public PlatformSettingsResponse get() {
        return toResponse(current());
    }

    /** Percent of a video that must be watched for the lesson to count as complete. */
    public int completionThresholdPct() {
        return current().getCompletionThresholdPct();
    }

    public boolean selfRegistrationEnabled() {
        return current().isSelfRegistrationEnabled();
    }

    /** Whether learners may replay a lesson they have already finished. */
    public boolean allowRewatchCompleted() {
        return current().isAllowRewatchCompleted();
    }

    /** Whether HR may review a lesson again after watching it to the end. */
    public boolean hrAllowRewatchReviewed() {
        return current().isHrAllowRewatchReviewed();
    }

    @Transactional
    public PlatformSettingsResponse update(UpdatePlatformSettingsRequest req, UUID actorId) {
        PlatformSettings s = repository.findById(PlatformSettings.ID).orElseGet(() -> PlatformSettings.builder().build());
        s.setDefaultVideosPerRelease(req.defaultVideosPerRelease());
        s.setDefaultReleaseIntervalDays(req.defaultReleaseIntervalDays());
        s.setDefaultPassingScorePct(req.defaultPassingScorePct());
        s.setCompletionThresholdPct(req.completionThresholdPct());
        s.setSelfRegistrationEnabled(req.selfRegistrationEnabled());
        if (req.allowRewatchCompleted() != null) {
            s.setAllowRewatchCompleted(req.allowRewatchCompleted());
        }
        if (req.hrAllowRewatchReviewed() != null) {
            s.setHrAllowRewatchReviewed(req.hrAllowRewatchReviewed());
        }
        s.setUpdatedAt(Instant.now());
        if (actorId != null) {
            userRepository.findById(actorId).ifPresent(s::setUpdatedBy);
        }
        return toResponse(repository.save(s));
    }

    @Transactional(readOnly = true)
    public SystemStatus system() {
        boolean db;
        int users = 0;
        try {
            users = (int) userRepository.count();
            db = true;
        } catch (RuntimeException ex) {
            db = false;
        }
        Boolean jobSetting = db ? current().getDeadlineEmailsEnabled() : null;
        boolean deadlineJob = jobSetting != null ? jobSetting : deadlineJobEnabled;
        return new SystemStatus(db, storageService.isEnabled(), emailService.isDeliveryEnabled(), deadlineJob,
                timezone, System.getProperty("java.version"),
                ManagementFactory.getRuntimeMXBean().getUptime() / 1000,
                (int) companyRepository.count(), users, (int) courseRepository.count());
    }

    private static PlatformSettingsResponse toResponse(PlatformSettings s) {
        return new PlatformSettingsResponse(s.getDefaultVideosPerRelease(), s.getDefaultReleaseIntervalDays(),
                s.getDefaultPassingScorePct(), s.getCompletionThresholdPct(), s.isSelfRegistrationEnabled(),
                s.isAllowRewatchCompleted(), s.isHrAllowRewatchReviewed(), s.getUpdatedAt(), s.getUpdatedBy() != null ? s.getUpdatedBy().getFullName() : null);
    }
}
