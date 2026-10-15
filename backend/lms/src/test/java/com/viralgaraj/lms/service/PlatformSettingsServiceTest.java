package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.SettingsDtos.PlatformSettingsResponse;
import com.viralgaraj.lms.dto.SettingsDtos.UpdatePlatformSettingsRequest;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.storage.StorageService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PlatformSettingsServiceTest {

    @Mock PlatformSettingsRepository repository;
    @Mock UserRepository userRepository;
    @Mock CompanyRepository companyRepository;
    @Mock CourseRepository courseRepository;
    @Mock StorageService storageService;
    @Mock EmailService emailService;
    @InjectMocks PlatformSettingsService service;

    @Test
    void fallsBackToBuiltInDefaultsWhenTheRowIsMissing() {
        when(repository.findById(PlatformSettings.ID)).thenReturn(Optional.empty());
        PlatformSettingsResponse r = service.get();
        assertThat(r.defaultVideosPerRelease()).isEqualTo(2);
        assertThat(r.defaultReleaseIntervalDays()).isEqualTo(7);
        assertThat(r.defaultPassingScorePct()).isEqualTo(70);
        assertThat(r.completionThresholdPct()).isEqualTo(95);
        assertThat(r.selfRegistrationEnabled()).isTrue();
        assertThat(r.allowRewatchCompleted()).isTrue();
        assertThat(r.hrAllowRewatchReviewed()).isTrue();
    }

    @Test
    void updateSavesAllValuesAndRecordsWhoChangedIt() {
        Company acme = Fixtures.company("Acme");
        User admin = Fixtures.user(acme, Role.ADMIN, "Root");
        PlatformSettings row = PlatformSettings.builder().build();
        when(repository.findById(PlatformSettings.ID)).thenReturn(Optional.of(row));
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));

        PlatformSettingsResponse r = service.update(new UpdatePlatformSettingsRequest(3, 14, 80, 90, false, false, false), admin.getId());

        assertThat(r.defaultVideosPerRelease()).isEqualTo(3);
        assertThat(r.defaultReleaseIntervalDays()).isEqualTo(14);
        assertThat(r.defaultPassingScorePct()).isEqualTo(80);
        assertThat(r.completionThresholdPct()).isEqualTo(90);
        assertThat(r.selfRegistrationEnabled()).isFalse();
        assertThat(r.allowRewatchCompleted()).isFalse();
        assertThat(r.hrAllowRewatchReviewed()).isFalse();
        assertThat(r.updatedByName()).isEqualTo("Root");
    }

    @Test
    void updateWithoutTheRewatchFieldsKeepsTheirValues() {
        PlatformSettings row = PlatformSettings.builder().allowRewatchCompleted(false).hrAllowRewatchReviewed(false).build();
        when(repository.findById(PlatformSettings.ID)).thenReturn(Optional.of(row));
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        PlatformSettingsResponse r = service.update(new UpdatePlatformSettingsRequest(2, 7, 70, 95, true, null, null), null);

        assertThat(r.allowRewatchCompleted()).isFalse();
        assertThat(r.hrAllowRewatchReviewed()).isFalse();
    }

    @Test
    void systemStatusReportsHealthAndCounts() {
        when(userRepository.count()).thenReturn(16L);
        when(companyRepository.count()).thenReturn(4L);
        when(courseRepository.count()).thenReturn(7L);
        when(storageService.isEnabled()).thenReturn(true);
        when(emailService.isDeliveryEnabled()).thenReturn(false);

        var s = service.system();

        assertThat(s.database()).isTrue();
        assertThat(s.storage()).isTrue();
        assertThat(s.emailDelivery()).isFalse();
        assertThat(s.users()).isEqualTo(16);
        assertThat(s.companies()).isEqualTo(4);
        assertThat(s.courses()).isEqualTo(7);
    }
}
