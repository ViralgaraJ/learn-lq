package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.CompanyEmailSettings;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailSettingsResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.PreviewRequest;
import com.viralgaraj.lms.dto.EmailSettingsDtos.TemplateInput;
import com.viralgaraj.lms.dto.EmailSettingsDtos.UpdateEmailSettingsRequest;
import com.viralgaraj.lms.repository.CompanyEmailSettingsRepository;
import com.viralgaraj.lms.repository.CompanyRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EmailSettingsServiceTest {

    @Mock CompanyEmailSettingsRepository settingsRepository;
    @Mock CompanyRepository companyRepository;
    @Mock EmailService emailService;
    @InjectMocks EmailSettingsService service;

    private final Company acme = Fixtures.company("Acme");
    private final Company globex = Fixtures.company("Globex");

    @BeforeEach
    void setup() {
        lenient().when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));
        lenient().when(companyRepository.findById(globex.getId())).thenReturn(Optional.of(globex));
        lenient().when(settingsRepository.findById(any())).thenReturn(Optional.empty());
        lenient().when(settingsRepository.save(any(CompanyEmailSettings.class))).thenAnswer(i -> i.getArgument(0));
        lenient().when(emailService.frontendUrl()).thenReturn("http://localhost:3000");
    }

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    private UpdateEmailSettingsRequest request(TemplateInput reminder) {
        return new UpdateEmailSettingsRequest(true, 3, true, false, reminder, null, null);
    }

    @Test
    void defaultsWhenNothingSaved() {
        TestSecurity.asHr(acme.getId());

        EmailSettingsResponse r = service.get(null);

        assertThat(r.reminderEnabled()).isTrue();
        assertThat(r.reminderDaysBefore()).isEqualTo(2);
        assertThat(r.overdueHrEnabled()).isTrue();
        assertThat(r.reminder().customized()).isFalse();
        assertThat(r.reminder().subject()).isEqualTo(r.reminder().defaultSubject());
        assertThat(r.reminder().placeholders()).contains("lessonTitle");
    }

    @Test
    void hrCannotReachAnotherCompanyEvenWithCompanyId() {
        TestSecurity.asHr(acme.getId());

        // resolveCompanyScope forces HR back to their own company.
        assertThat(service.get(globex.getId()).companyId()).isEqualTo(acme.getId().toString());
    }

    @Test
    void adminMustNameACompany() {
        TestSecurity.asAdmin();
        assertThatThrownBy(() -> service.get(null)).isInstanceOf(BadRequestException.class);
        assertThat(service.get(globex.getId()).companyName()).isEqualTo("Globex");
    }

    @Test
    void savesCustomWordingAndFlagsIt() {
        TestSecurity.asHr(acme.getId());

        EmailSettingsResponse r = service.update(null, request(new TemplateInput("Hurry up {{employeeName}}", "Custom body")));

        assertThat(r.reminderDaysBefore()).isEqualTo(3);
        assertThat(r.overdueHrEnabled()).isFalse();
        assertThat(r.reminder().customized()).isTrue();
        assertThat(r.reminder().subject()).isEqualTo("Hurry up {{employeeName}}");
        assertThat(r.reminder().body()).isEqualTo("Custom body");
        assertThat(r.overdue().customized()).isFalse();
    }

    @Test
    void wordingIdenticalToDefaultOrBlankIsStoredAsDefault() {
        TestSecurity.asHr(acme.getId());
        String defSubject = EmailTemplates.defaultSubject(DeadlineEmailType.REMINDER);

        EmailSettingsResponse r = service.update(null, request(new TemplateInput(defSubject, "   ")));

        assertThat(r.reminder().customized()).isFalse();
    }

    @Test
    void previewUsesUnsavedTextAndEscapesHtml() {
        TestSecurity.asHr(acme.getId());

        var p = service.preview(null, new PreviewRequest("reminder", "Yo {{employeeName}}", "<b>Hi</b> {{lessonTitle}}"));

        assertThat(p.subject()).isEqualTo("Yo Alex");
        assertThat(p.html()).contains("&lt;b&gt;Hi&lt;/b&gt;").contains("Spotting phishing emails");
    }

    @Test
    void unknownEmailTypeIsRejected() {
        TestSecurity.asHr(acme.getId());
        assertThatThrownBy(() -> service.preview(null, new PreviewRequest("nope", null, null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void testEmailIsNotSentWhenDeliveryDisabled() {
        TestSecurity.asHr(acme.getId());
        when(emailService.isDeliveryEnabled()).thenReturn(false);

        var r = service.sendTest(null, new PreviewRequest("reminder", null, null));

        assertThat(r.sent()).isFalse();
        verify(emailService, never()).sendHtml(any(), any(), any(), any());
    }

    @Test
    void anonymousCallerIsRejected() {
        assertThatThrownBy(() -> service.get(null)).isInstanceOf(AccessDeniedException.class);
    }
}
