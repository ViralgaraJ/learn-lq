package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccessRequestNotifierTest {

    @Mock UserRepository userRepository;
    @Mock EmailService emailService;
    @InjectMocks AccessRequestNotifier notifier;

    private final Company acme = Fixtures.company("Acme");

    @Test
    void notifiesTheCompanysActiveHrOnly() {
        User requester = Fixtures.user(acme, Role.EMPLOYEE, "New Hire");
        User hr = Fixtures.user(acme, Role.HR, "Hana Boss");
        User inactiveHr = Fixtures.user(acme, Role.HR, "Old Hr");
        inactiveHr.setStatus(UserStatus.INACTIVE);
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.HR))
                .thenReturn(List.of(hr, inactiveHr));

        notifier.notifyApprovers(requester);

        verify(emailService).sendAccessRequestNotice(hr, requester);
        verify(emailService, never()).sendAccessRequestNotice(eq(inactiveHr), any());
        // Admins aren't emailed while the company has HR to decide.
        verify(userRepository, never()).findByRoleOrderByFullNameAsc(Role.ADMIN);
    }

    @Test
    void fallsBackToAdminsWhenTheCompanyHasNoActiveHr() {
        User requester = Fixtures.user(acme, Role.EMPLOYEE, "New Hire");
        User admin = Fixtures.user(acme, Role.ADMIN, "Root Admin");
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.HR)).thenReturn(List.of());
        when(userRepository.findByRoleOrderByFullNameAsc(Role.ADMIN)).thenReturn(List.of(admin));

        notifier.notifyApprovers(requester);

        verify(emailService).sendAccessRequestNotice(admin, requester);
    }
}
