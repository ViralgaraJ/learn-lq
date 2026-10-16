package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.UserSession;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.UserSessionRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.service.SessionPolicyService.SessionPolicy;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionAdminServiceTest {

    @Mock SessionService sessionService;
    @Mock SessionPolicyService policyService;
    @Mock UserSessionRepository sessionRepository;
    @Mock UserRepository userRepository;
    @Mock CompanyRepository companyRepository;
    @Mock PlatformSettingsRepository platformSettingsRepository;
    @Mock PlatformSettingsService platformSettingsService;
    @Mock AuditService auditService;
    @InjectMocks SessionAdminService service;

    private final Company acme = Fixtures.company("Acme");
    private final Company other = Fixtures.company("Other");

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    private User stored(User u) {
        when(userRepository.findById(u.getId())).thenReturn(Optional.of(u));
        lenient().when(policyService.effective(u)).thenReturn(new SessionPolicy(1, SessionLimitMode.SIGN_OUT_OLDEST, 720, "platform"));
        return u;
    }

    private UserSession sessionOf(User u) {
        UserSession s = UserSession.builder().id(UUID.randomUUID()).user(u)
                .expiresAt(Instant.now().plusSeconds(60)).build();
        when(sessionRepository.findById(s.getId())).thenReturn(Optional.of(s));
        return s;
    }

    @Test
    void hrCanSeeAndSignOutEmployeesOfTheirOwnCompany() {
        User emp = stored(Fixtures.employee(acme, "Em Ploy"));
        UserSession s = sessionOf(emp);
        TestSecurity.asHr(acme.getId());

        assertThat(service.userSessions(emp.getId()).fullName()).isEqualTo("Em Ploy");
        service.signOutUserSession(emp.getId(), s.getId());

        verify(sessionService).revoke(eq(s), eq(SessionRevokeReason.ADMIN), any());
    }

    @Test
    void hrCannotReachAnotherCompanyOrOtherStaff() {
        User outsider = stored(Fixtures.employee(other, "Out Sider"));
        User colleague = stored(Fixtures.user(acme, Role.HR, "Co League"));
        TestSecurity.asHr(acme.getId());

        assertThatThrownBy(() -> service.userSessions(outsider.getId())).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.signOutAllUserSessions(colleague.getId())).isInstanceOf(AccessDeniedException.class);
        verify(sessionService, never()).revokeAllForUser(any(), any(), any(), any());
    }

    @Test
    void aSessionIdFromAnotherUserIsNotFound() {
        User emp = stored(Fixtures.employee(acme, "Em Ploy"));
        UserSession foreign = sessionOf(Fixtures.employee(acme, "Some One"));
        TestSecurity.asAdmin();

        assertThatThrownBy(() -> service.signOutUserSession(emp.getId(), foreign.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void signingOutYourOwnDevicesKeepsTheCurrentOne() {
        User me = stored(Fixtures.employee(acme, "Me Self"));
        UUID current = UUID.randomUUID();
        AuthPrincipal principal = new AuthPrincipal(me.getId(), me.getEmail(), Role.EMPLOYEE, acme.getId(), null, current);

        service.signOutMyOtherSessions(principal);

        verify(sessionService).revokeAllForUser(me, SessionRevokeReason.SIGNED_OUT_ELSEWHERE, me.getId(), current);
    }

    @Test
    void signingOutThisDeviceCountsAsALogout() {
        User me = Fixtures.employee(acme, "Me Self");
        UserSession s = sessionOf(me);
        AuthPrincipal principal = new AuthPrincipal(me.getId(), me.getEmail(), Role.EMPLOYEE, acme.getId(), null, s.getId());

        service.signOutMySession(principal, s.getId());

        verify(sessionService).revoke(s, SessionRevokeReason.LOGOUT, me.getId());
    }

    @Test
    void companyPolicyAcceptsBlankModeAsInherit() {
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));
        when(platformSettingsService.current()).thenReturn(com.viralgaraj.lms.domain.PlatformSettings.builder().build());
        acme.setSessionLimitMode(SessionLimitMode.BLOCK_NEW);

        var res = service.updateCompanyPolicy(acme.getId(),
                new com.viralgaraj.lms.dto.SessionDtos.CompanySessionPolicy(2, null, ""));

        assertThat(acme.getEmployeeMaxDevices()).isEqualTo(2);
        assertThat(acme.getSessionLimitMode()).isNull();
        assertThat(res.platform().employeeMaxDevices()).isEqualTo(1);
        assertThat(List.of(res.overrides().employeeMaxDevices())).containsExactly(2);
    }
}
