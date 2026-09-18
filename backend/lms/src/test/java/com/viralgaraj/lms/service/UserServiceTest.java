package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.UserDtos.CreateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UpdateUserRequest;
import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserServiceTest {

    @Mock UserRepository userRepository;
    @Mock DepartmentRepository departmentRepository;
    @Mock CompanyService companyService;
    @Mock AuthService authService;
    @InjectMocks UserService userService;

    private final Company acme = Fixtures.company("Acme");
    private final Company beta = Fixtures.company("Beta");

    @Test
    void listFiltersByCompanyAndSortsByName() {
        User z = Fixtures.user(acme, Role.EMPLOYEE, "Zoe");
        User a = Fixtures.user(acme, Role.HR, "Alice");
        User other = Fixtures.user(beta, Role.EMPLOYEE, "Bob");
        when(userRepository.findAll()).thenReturn(List.of(z, a, other));

        List<UserResponse> scoped = userService.list(acme.getId());
        assertThat(scoped).extracting(UserResponse::fullName).containsExactly("Alice", "Zoe");
    }

    @Test
    void listWithNullCompanyReturnsAll() {
        when(userRepository.findAll()).thenReturn(List.of(
                Fixtures.user(acme, Role.HR, "Alice"), Fixtures.user(beta, Role.EMPLOYEE, "Bob")));
        assertThat(userService.list(null)).hasSize(2);
    }

    @Test
    void createRejectsDuplicateEmail() {
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(true);
        assertThatThrownBy(() -> userService.create(new CreateUserRequest("A", "a@x.com", "HR", null, acme.getId())))
                .isInstanceOf(ConflictException.class);
        verify(authService, never()).sendInvite(any());
    }

    @Test
    void createRequiresCompany() {
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        assertThatThrownBy(() -> userService.create(new CreateUserRequest("A", "a@x.com", "HR", null, null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void createPersistsPendingUserAndSendsInvite() {
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(userRepository.save(any())).thenAnswer(inv -> { User u = inv.getArgument(0); u.setId(UUID.randomUUID()); return u; });

        UserResponse out = userService.create(new CreateUserRequest("New Hire", "New@X.com", "EMPLOYEE", null, acme.getId()));

        assertThat(out.email()).isEqualTo("new@x.com"); // lower-cased
        assertThat(out.status()).isEqualTo(UserStatus.PENDING.name());
        assertThat(out.companyId()).isEqualTo(acme.getId().toString());
        verify(authService).sendInvite(any(User.class));
    }

    @Test
    void createResolvesExistingDepartment() {
        Department eng = Fixtures.department(acme, "Engineering");
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Engineering")).thenReturn(Optional.of(eng));
        when(userRepository.save(any())).thenAnswer(inv -> { User u = inv.getArgument(0); u.setId(UUID.randomUUID()); return u; });

        UserResponse out = userService.create(new CreateUserRequest("A", "a@x.com", "HR", "Engineering", acme.getId()));
        assertThat(out.department()).isEqualTo("Engineering");
        verify(departmentRepository, never()).save(any());
    }

    @Test
    void createRejectsInvalidRole() {
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        assertThatThrownBy(() -> userService.create(new CreateUserRequest("A", "a@x.com", "WIZARD", null, acme.getId())))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void updateChangesRoleStatusDepartment() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Bob");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Sales"))
                .thenReturn(Optional.of(Fixtures.department(acme, "Sales")));

        userService.update(user.getId(), new UpdateUserRequest("HR", "INACTIVE", "Sales"));
        assertThat(user.getRole()).isEqualTo(Role.HR);
        assertThat(user.getStatus()).isEqualTo(UserStatus.INACTIVE);
        assertThat(user.getDepartment().getName()).isEqualTo("Sales");
    }

    @Test
    void updateRejectsInvalidStatus() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Bob");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        assertThatThrownBy(() -> userService.update(user.getId(), new UpdateUserRequest(null, "ASLEEP", null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void updateThrowsWhenUserMissing() {
        UUID id = UUID.randomUUID();
        when(userRepository.findById(id)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> userService.update(id, new UpdateUserRequest("HR", null, null)))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
