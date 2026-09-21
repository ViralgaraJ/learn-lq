package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.CompanyEmailSettings;
import com.viralgaraj.lms.domain.EmailNotificationLog;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.RunSummary;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.EmailNotificationLogRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DeadlineEmailServiceTest {

    @Mock CompanyRepository companyRepository;
    @Mock UserRepository userRepository;
    @Mock CourseRepository courseRepository;
    @Mock AlertNotificationService alertService;
    @Mock EmailSettingsService settingsService;
    @Mock EmailNotificationLogRepository logRepository;
    @Mock EmailService emailService;
    @InjectMocks DeadlineEmailService service;

    private final LocalDate today = LocalDate.of(2026, 9, 21);
    private final Company acme = Fixtures.company("Acme");
    private final User mia = Fixtures.employee(acme, "Mia Perera");
    private final User hr = Fixtures.user(acme, Role.HR, "Hana Boss");
    private CompanyEmailSettings settings;

    @BeforeEach
    void setup() {
        settings = CompanyEmailSettings.defaults(acme.getId());
        lenient().when(emailService.isDeliveryEnabled()).thenReturn(true);
        lenient().when(companyRepository.findAll()).thenReturn(List.of(acme));
        lenient().when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of());
        lenient().when(settingsService.effective(acme.getId())).thenAnswer(i -> settings);
        lenient().when(settingsService.dashboardLink(any())).thenReturn("http://x/dash");
        lenient().when(settingsService.render(any(), any(), anyMap()))
                .thenReturn(new EmailTemplates.Rendered("subject", "<p>html</p>"));
        lenient().when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE))
                .thenReturn(List.of(mia));
        lenient().when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.HR))
                .thenReturn(List.of(hr));
        lenient().when(logRepository
                        .existsByTypeAndUserIdAndCourseSlugAndSectionPositionAndDeadlineAndRecipientIgnoreCase(
                                anyString(), any(), anyString(), anyInt(), any(), anyString()))
                .thenReturn(false);
        lenient().when(emailService.sendHtml(anyString(), anyString(), anyString(), anyString())).thenReturn(true);
    }

    private AlertResponse alert(String type, int daysUntil) {
        return new AlertResponse("id", type, "t", "b", mia.getId().toString(), null,
                "c1", "Course One", 3, "Lesson Three", daysUntil);
    }

    private void alerts(AlertResponse... a) {
        when(alertService.alertsForEmployee(mia, List.of(), today, settings.getReminderDaysBefore()))
                .thenReturn(List.of(a));
    }

    @Test
    void reminderGoesToEmployeeAndIsLogged() {
        alerts(alert("due-soon", 2));

        RunSummary r = service.run(today, false, null);

        assertThat(r.reminders()).isEqualTo(1);
        assertThat(r.hrDigests()).isZero();
        verify(emailService).sendHtml(eq(mia.getEmail()), anyString(), anyString(), anyString());
        ArgumentCaptor<EmailNotificationLog> saved = ArgumentCaptor.forClass(EmailNotificationLog.class);
        verify(logRepository).save(saved.capture());
        assertThat(saved.getValue().getType()).isEqualTo("REMINDER");
        assertThat(saved.getValue().getDeadline()).isEqualTo(today.plusDays(2));
        assertThat(saved.getValue().getCourseSlug()).isEqualTo("c1");
    }

    @Test
    void overdueEmailsEmployeeAndHrGetsDigest() {
        alerts(alert("overdue", -3));

        RunSummary r = service.run(today, false, null);

        assertThat(r.overdueEmployee()).isEqualTo(1);
        assertThat(r.hrDigests()).isEqualTo(1);
        assertThat(r.hrItems()).isEqualTo(1);
        verify(emailService).sendHtml(eq(mia.getEmail()), anyString(), anyString(), anyString());
        verify(emailService).sendHtml(eq(hr.getEmail()), anyString(), anyString(), anyString());

        ArgumentCaptor<Map<String, String>> vars = ArgumentCaptor.forClass(Map.class);
        verify(settingsService, times(2)).render(any(), any(), vars.capture());
        Map<String, String> hrVars = vars.getAllValues().stream()
                .filter(m -> m.containsKey("overdueList")).findFirst().orElseThrow();
        assertThat(hrVars.get("overdueList")).contains("Mia Perera").contains("Lesson Three").contains("3 days overdue");
        assertThat(hrVars.get("overdueCount")).isEqualTo("1");
    }

    @Test
    void alreadySentEmailsAreNotRepeated() {
        alerts(alert("overdue", -3));
        when(logRepository.existsByTypeAndUserIdAndCourseSlugAndSectionPositionAndDeadlineAndRecipientIgnoreCase(
                anyString(), any(), anyString(), anyInt(), any(), anyString())).thenReturn(true);

        RunSummary r = service.run(today, false, null);

        assertThat(r.overdueEmployee()).isZero();
        assertThat(r.hrDigests()).isZero();
        assertThat(r.skippedDuplicates()).isEqualTo(2);
        verify(emailService, never()).sendHtml(anyString(), anyString(), anyString(), anyString());
        verify(logRepository, never()).save(any());
    }

    @Test
    void failedSendIsNotLoggedSoItRetries() {
        alerts(alert("due-soon", 1));
        when(emailService.sendHtml(anyString(), anyString(), anyString(), anyString())).thenReturn(false);

        RunSummary r = service.run(today, false, null);

        assertThat(r.reminders()).isZero();
        assertThat(r.failed()).isEqualTo(1);
        verify(logRepository, never()).save(any());
    }

    @Test
    void dryRunSendsAndRecordsNothing() {
        alerts(alert("overdue", -1), alert("due-soon", 2));

        RunSummary r = service.run(today, true, null);

        assertThat(r.dryRun()).isTrue();
        assertThat(r.reminders()).isEqualTo(1);
        assertThat(r.overdueEmployee()).isEqualTo(1);
        assertThat(r.hrDigests()).isEqualTo(1);
        verify(emailService, never()).sendHtml(anyString(), anyString(), anyString(), anyString());
        verify(logRepository, never()).save(any());
    }

    @Test
    void skipsEverythingWhenDeliveryDisabled() {
        when(emailService.isDeliveryEnabled()).thenReturn(false);

        RunSummary r = service.run(today, false, null);

        assertThat(r.deliveryEnabled()).isFalse();
        assertThat(r.message()).isNotBlank();
        verify(alertService, never()).alertsForEmployee(any(), any(), any(), anyInt());
    }

    @Test
    void companyCanSwitchEmailsOff() {
        settings.setReminderEnabled(false);
        settings.setOverdueEmployeeEnabled(false);
        settings.setOverdueHrEnabled(false);

        RunSummary r = service.run(today, false, null);

        assertThat(r.reminders() + r.overdueEmployee() + r.hrDigests()).isZero();
        verify(alertService, never()).alertsForEmployee(any(), any(), any(), anyInt());
    }

    @Test
    void hrSwitchOffKeepsEmployeeEmails() {
        settings.setOverdueHrEnabled(false);
        alerts(alert("overdue", -2));

        RunSummary r = service.run(today, false, null);

        assertThat(r.overdueEmployee()).isEqualTo(1);
        assertThat(r.hrDigests()).isZero();
        verify(emailService, never()).sendHtml(eq(hr.getEmail()), anyString(), anyString(), anyString());
    }

    @Test
    void inactiveEmployeesAreIgnored() {
        mia.setStatus(com.viralgaraj.lms.domain.enums.UserStatus.INACTIVE);

        RunSummary r = service.run(today, false, null);

        assertThat(r.reminders() + r.overdueEmployee()).isZero();
        verify(alertService, never()).alertsForEmployee(any(), any(), any(), anyInt());
    }
}
