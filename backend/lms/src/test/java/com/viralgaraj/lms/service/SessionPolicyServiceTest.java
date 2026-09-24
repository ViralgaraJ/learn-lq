package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import com.viralgaraj.lms.service.SessionPolicyService.SessionPolicy;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionPolicyServiceTest {

    @Mock PlatformSettingsService platformSettingsService;
    @InjectMocks SessionPolicyService service;

    private final Company acme = Fixtures.company("Acme");
    private final PlatformSettings platform = PlatformSettings.builder().build();

    @BeforeEach
    void setup() {
        when(platformSettingsService.current()).thenReturn(platform);
    }

    @Test
    void defaultsLimitEmployeesToOneDeviceAndLeaveStaffUnlimited() {
        SessionPolicy employee = service.effective(Fixtures.employee(acme, "E"));
        assertThat(employee.maxDevices()).isEqualTo(1);
        assertThat(employee.mode()).isEqualTo(SessionLimitMode.SIGN_OUT_OLDEST);
        assertThat(employee.maxDevicesSource()).isEqualTo("platform");

        assertThat(service.effective(Fixtures.user(acme, Role.HR, "H")).limited()).isFalse();
        assertThat(service.effective(Fixtures.user(acme, Role.ADMIN, "A")).limited()).isFalse();
    }

    @Test
    void companyOverridesThePlatform() {
        acme.setEmployeeMaxDevices(3);
        acme.setSessionLimitMode(SessionLimitMode.BLOCK_NEW);

        SessionPolicy p = service.effective(Fixtures.employee(acme, "E"));

        assertThat(p.maxDevices()).isEqualTo(3);
        assertThat(p.mode()).isEqualTo(SessionLimitMode.BLOCK_NEW);
        assertThat(p.maxDevicesSource()).isEqualTo("company");
    }

    @Test
    void aUserExceptionBeatsTheCompany() {
        acme.setEmployeeMaxDevices(3);
        User u = Fixtures.employee(acme, "E");
        u.setMaxDevicesOverride(2);

        SessionPolicy p = service.effective(u);

        assertThat(p.maxDevices()).isEqualTo(2);
        assertThat(p.maxDevicesSource()).isEqualTo("user");
    }

    @Test
    void platformAdminsIgnoreTheirCompanysOverrides() {
        acme.setSessionLimitMode(SessionLimitMode.BLOCK_NEW);
        platform.setAdminMaxDevices(2);

        SessionPolicy p = service.effective(Fixtures.user(acme, Role.ADMIN, "A"));

        assertThat(p.maxDevices()).isEqualTo(2);
        assertThat(p.mode()).isEqualTo(SessionLimitMode.SIGN_OUT_OLDEST);
    }
}
