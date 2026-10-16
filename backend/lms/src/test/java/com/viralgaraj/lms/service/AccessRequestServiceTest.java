package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccessRequestServiceTest {

    @Mock UserRepository userRepository;
    @Mock AuthService authService;
    @Mock AuditService auditService;
    @Mock SeatService seatService;
    @InjectMocks AccessRequestService service;

    private final Company acme = Fixtures.company("Acme");
    private final Company globex = Fixtures.company("Globex");
    private User request;

    @BeforeEach
    void setup() {
        request = Fixtures.employee(acme, "New Hire");
        request.setStatus(UserStatus.PENDING);
        request.setAwaitingApproval(true);
    }

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    @Test
    void hrSeesOnlyOwnCompanyRequests() {
        TestSecurity.asHr(acme.getId());
        when(userRepository.findByCompany_IdAndAwaitingApprovalTrueOrderByCreatedAtAsc(acme.getId()))
                .thenReturn(List.of(request));

        // Asking for another company is ignored: HR is pinned to their own.
        List<UserResponse> list = service.list(globex.getId());

        assertThat(list).singleElement().satisfies(u -> assertThat(u.awaitingApproval()).isTrue());
        verify(userRepository, never()).findByAwaitingApprovalTrueOrderByCreatedAtAsc();
    }

    @Test
    void adminSeesEveryCompanysRequests() {
        TestSecurity.asAdmin();
        when(userRepository.findByAwaitingApprovalTrueOrderByCreatedAtAsc()).thenReturn(List.of(request));

        assertThat(service.list(null)).hasSize(1);
    }

    @Test
    void approveClearsFlagAndSendsSetPasswordEmail() {
        TestSecurity.asHr(acme.getId());
        when(userRepository.findById(request.getId())).thenReturn(Optional.of(request));

        UserResponse res = service.approve(request.getId());

        assertThat(request.isAwaitingApproval()).isFalse();
        assertThat(request.getStatus()).isEqualTo(UserStatus.PENDING); // ACTIVE only once they set a password
        assertThat(res.awaitingApproval()).isFalse();
        verify(authService).sendApproval(request);
    }

    @Test
    void rejectDeactivatesWithoutEmailing() {
        TestSecurity.asAdmin();
        when(userRepository.findById(request.getId())).thenReturn(Optional.of(request));

        service.reject(request.getId());

        assertThat(request.getStatus()).isEqualTo(UserStatus.INACTIVE);
        assertThat(request.isAwaitingApproval()).isFalse();
        verify(authService, never()).sendApproval(request);
    }

    @Test
    void hrCannotDecideAnotherCompanysRequest() {
        TestSecurity.asHr(globex.getId());
        when(userRepository.findById(request.getId())).thenReturn(Optional.of(request));

        assertThatThrownBy(() -> service.approve(request.getId())).isInstanceOf(AccessDeniedException.class);
        assertThat(request.isAwaitingApproval()).isTrue();
        verify(authService, never()).sendApproval(request);
    }

    @Test
    void alreadyHandledRequestIsRejectedWithConflict() {
        TestSecurity.asAdmin();
        request.setAwaitingApproval(false);
        when(userRepository.findById(request.getId())).thenReturn(Optional.of(request));

        assertThatThrownBy(() -> service.approve(request.getId())).isInstanceOf(ConflictException.class);
        assertThatThrownBy(() -> service.reject(request.getId())).isInstanceOf(ConflictException.class);
    }

    @Test
    void employeesAreNotAllowedByRoleGuardOnly() {
        // Role gating lives on the controller (@PreAuthorize); the service still
        // refuses an employee reaching another company's request.
        TestSecurity.as(Role.EMPLOYEE, java.util.UUID.randomUUID(), globex.getId());
        when(userRepository.findById(request.getId())).thenReturn(Optional.of(request));

        assertThatThrownBy(() -> service.approve(request.getId())).isInstanceOf(AccessDeniedException.class);
    }
}
