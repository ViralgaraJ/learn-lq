package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailOverview;
import com.viralgaraj.lms.repository.CompanyEmailSettingsRepository;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.EmailNotificationLogRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EmailActivityServiceTest {

    @Mock EmailNotificationLogRepository logRepository;
    @Mock CompanyRepository companyRepository;
    @Mock CompanyEmailSettingsRepository settingsRepository;
    @Mock UserRepository userRepository;
    @Mock CourseRepository courseRepository;
    @Mock EmailService emailService;
    @Mock MailPolicy mailPolicy;
    @Mock DeadlineJobSettings jobSettings;
    @Mock com.viralgaraj.lms.repository.EmailOutboxRepository outboxRepository;
    @InjectMocks EmailActivityService service;

    private final Company acme = Fixtures.company("Acme");

    private void config(boolean scheduler) {
        org.mockito.Mockito.lenient().when(jobSettings.state()).thenReturn(new DeadlineJobSettings.State(
                scheduler, 8, "Asia/Colombo", null, scheduler ? Instant.now().plusSeconds(3600) : null));
        org.mockito.Mockito.lenient().when(emailService.mode()).thenReturn(MailPolicy.Mode.LIVE);
    }

    @Test
    void overviewSumsVolumesPerCompanyAndTypeAndReportsSchedulerState() {
        config(true);
        Instant last = Instant.parse("2026-09-01T08:00:00Z");
        when(companyRepository.findAll()).thenReturn(List.of(acme));
        when(settingsRepository.findAll()).thenReturn(List.of());
        when(emailService.isDeliveryEnabled()).thenReturn(true);
        List<Object[]> stats = List.<Object[]>of(
                new Object[]{acme.getId(), "REMINDER", 3L}, new Object[]{acme.getId(), "OVERDUE_HR", 1L});
        when(logRepository.countsSince(any())).thenReturn(stats);
        when(logRepository.lastSentPerCompany()).thenReturn(List.<Object[]>of(new Object[]{acme.getId(), last}));

        EmailOverview o = service.overview();

        assertThat(o.schedulerEnabled()).isTrue();
        assertThat(o.nextRunAt()).isNotNull();
        assertThat(o.deliveryEnabled()).isTrue();
        assertThat(o.sent30d()).isEqualTo(4);
        assertThat(o.reminders30d()).isEqualTo(3);
        assertThat(o.digests30d()).isEqualTo(1);
        assertThat(o.companies()).singleElement().satisfies(c -> {
            assertThat(c.sent7d()).isEqualTo(4);
            assertThat(c.lastSentAt()).isEqualTo(last);
            assertThat(c.reminderEnabled()).isTrue();
            assertThat(c.customized()).isFalse();
        });
    }

    @Test
    void overviewHasNoNextRunWhenSchedulerIsOff() {
        config(false);
        when(companyRepository.findAll()).thenReturn(List.of());
        when(settingsRepository.findAll()).thenReturn(List.of());
        when(logRepository.countsSince(any())).thenReturn(List.of());
        when(logRepository.lastSentPerCompany()).thenReturn(List.of());
        assertThat(service.overview().nextRunAt()).isNull();
    }
}
