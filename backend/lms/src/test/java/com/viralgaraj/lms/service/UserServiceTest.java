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
import com.viralgaraj.lms.dto.UserDtos.UserPage;
import com.viralgaraj.lms.service.UserService.UserPageQuery;
import com.viralgaraj.lms.service.UserService.UserSort;
import com.viralgaraj.lms.service.UserService.UserTab;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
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
    @Mock com.viralgaraj.lms.repository.RefreshTokenRepository refreshTokenRepository;
    @Mock SessionService sessionService;
    @Mock com.viralgaraj.lms.repository.EmployeeScheduleRepository scheduleRepository;
    @Mock com.viralgaraj.lms.service.privacy.PersonalDataEraser personalDataEraser;
    @InjectMocks UserService userService;

    private final Company acme = Fixtures.company("Acme");
    private final Company beta = Fixtures.company("Beta");

    // ── Server-side paging (admin Users page) ────────────────────────────────────

    @SuppressWarnings("unchecked")
    private Pageable pageRequestFor(UserPageQuery q, int page, int size) {
        when(userRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenAnswer(inv -> new PageImpl<User>(List.of(), inv.getArgument(1), 0));
        userService.page(q, page, size);
        ArgumentCaptor<Pageable> pr = ArgumentCaptor.forClass(Pageable.class);
        verify(userRepository).findAll(any(Specification.class), pr.capture());
        return pr.getValue();
    }

    @Test
    void pageClampsSizeAndPutsRequestsFirst() {
        Pageable p = pageRequestFor(new UserPageQuery(null, UserTab.ALL, null, null, UserSort.NAME), -3, 5000);
        assertThat(p.getPageNumber()).isZero();
        assertThat(p.getPageSize()).isEqualTo(UserService.MAX_PAGE_SIZE);
        assertThat(p.getSort().toList()).extracting(Sort.Order::getProperty)
                .containsExactly("awaitingApproval", "fullName", "id");
        assertThat(p.getSort().getOrderFor("awaitingApproval").getDirection()).isEqualTo(Sort.Direction.DESC);
        assertThat(p.getSort().getOrderFor("fullName").isIgnoreCase()).isTrue();
    }

    @Test
    void pageSortsByLastSignInWithNeverSignedInLast() {
        Pageable p = pageRequestFor(new UserPageQuery(null, UserTab.ALL, null, null, UserSort.ACTIVE), 2, 25);
        assertThat(p.getPageNumber()).isEqualTo(2);
        assertThat(p.getPageSize()).isEqualTo(25);
        Sort.Order o = p.getSort().getOrderFor("lastLoginAt");
        assertThat(o.getDirection()).isEqualTo(Sort.Direction.DESC);
        assertThat(o.getNullHandling()).isEqualTo(Sort.NullHandling.NULLS_LAST);
    }

    @Test
    void pageDefaultsToNewestFirst() {
        Pageable p = pageRequestFor(new UserPageQuery(null, null, null, null, null), 0, 25);
        assertThat(p.getSort().getOrderFor("createdAt").getDirection()).isEqualTo(Sort.Direction.DESC);
    }

    @Test
    @SuppressWarnings("unchecked")
    void pageReturnsItemsTotalAndPlatformWideTabAndRoleCounts() {
        User emp = Fixtures.user(acme, Role.EMPLOYEE, "Zoe");
        java.time.LocalDate start = emp.getJoinedAt().plusDays(3);
        when(userRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenAnswer(inv -> new PageImpl<>(List.of(emp), inv.getArgument(1), 41));
        when(userRepository.countByRoleStatusAndApproval()).thenReturn(List.of(
                new Object[]{Role.EMPLOYEE, UserStatus.ACTIVE, false, 7L},
                new Object[]{Role.EMPLOYEE, UserStatus.PENDING, true, 2L},
                new Object[]{Role.HR, UserStatus.INACTIVE, false, 1L}));
        when(scheduleRepository.findAllById(List.of(emp.getId()))).thenReturn(List.of(Fixtures.schedule(emp, start)));

        UserPage out = userService.page(new UserPageQuery("zo", UserTab.ACTIVE, Role.EMPLOYEE, acme.getId(), null), 1, 20);
        assertThat(out.items()).extracting(UserResponse::fullName).containsExactly("Zoe");
        assertThat(out.items().get(0).programStartDate()).isEqualTo(start);
        assertThat(out.page()).isEqualTo(1);
        assertThat(out.size()).isEqualTo(20);
        assertThat(out.total()).isEqualTo(41);
        assertThat(out.counts()).containsExactly(
                org.assertj.core.api.Assertions.entry("ALL", 10L), org.assertj.core.api.Assertions.entry("ACTIVE", 7L),
                org.assertj.core.api.Assertions.entry("PENDING", 0L), org.assertj.core.api.Assertions.entry("INACTIVE", 1L),
                org.assertj.core.api.Assertions.entry("REQUESTS", 2L));
        assertThat(out.roles()).containsEntry("EMPLOYEE", 9L).containsEntry("HR", 1L).containsEntry("ADMIN", 0L);
    }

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
    void listShowsEachEmployeesProgramStartApartFromTheirJoinedDate() {
        User emp = Fixtures.user(acme, Role.EMPLOYEE, "Zoe");
        User hr = Fixtures.user(acme, Role.HR, "Alice");
        java.time.LocalDate start = emp.getJoinedAt().plusDays(10);
        when(userRepository.findAll()).thenReturn(List.of(emp, hr));
        when(scheduleRepository.findAllById(List.of(emp.getId()))).thenReturn(List.of(Fixtures.schedule(emp, start)));

        List<UserResponse> out = userService.list(null);
        assertThat(out).filteredOn(u -> u.fullName().equals("Zoe")).singleElement()
                .satisfies(u -> {
                    assertThat(u.programStartDate()).isEqualTo(start);
                    assertThat(u.joinedAt()).isEqualTo(emp.getJoinedAt());
                });
        assertThat(out).filteredOn(u -> u.fullName().equals("Alice")).singleElement()
                .satisfies(u -> assertThat(u.programStartDate()).isNull());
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
        verify(sessionService).revokeAllForUser(eq(user),
                eq(com.viralgaraj.lms.domain.enums.SessionRevokeReason.ACCOUNT_CHANGED), any(), isNull());
    }

    @Test
    void updateCannotBypassAPendingAccessRequest() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Requester");
        user.setStatus(UserStatus.PENDING);
        user.setAwaitingApproval(true);
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> userService.update(user.getId(), new UpdateUserRequest(null, "ACTIVE", null)))
                .isInstanceOf(BadRequestException.class);
        assertThat(user.getStatus()).isEqualTo(UserStatus.PENDING);
    }

    @Test
    void reactivatingAPasswordlessUserSendsAnInviteInsteadOfActivating() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Rejected Person");
        user.setStatus(UserStatus.INACTIVE);
        user.setPasswordHash(null);
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));

        userService.update(user.getId(), new UpdateUserRequest(null, "ACTIVE", null));

        assertThat(user.getStatus()).isEqualTo(UserStatus.PENDING);
        verify(authService).sendInvite(user);
    }

    @Test
    void reactivatingAUserWithAPasswordActivatesDirectly() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Returning");
        user.setStatus(UserStatus.INACTIVE);
        user.setPasswordHash("hash");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));

        userService.update(user.getId(), new UpdateUserRequest(null, "ACTIVE", null));

        assertThat(user.getStatus()).isEqualTo(UserStatus.ACTIVE);
        verify(authService, never()).sendInvite(any());
    }

    @Test
    void pendingAccountCannotBeActivatedManually() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Invited Ivy");
        user.setStatus(UserStatus.PENDING);
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> userService.update(user.getId(), new UpdateUserRequest(null, "ACTIVE", null)))
                .isInstanceOf(BadRequestException.class);
        assertThat(user.getStatus()).isEqualTo(UserStatus.PENDING);
        verify(authService, never()).sendInvite(any());
    }

    @Test
    void updateRejectsInvalidStatus() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Bob");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        assertThatThrownBy(() -> userService.update(user.getId(), new UpdateUserRequest(null, "ASLEEP", null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void updateRenamesAndChangesEmail() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Bob");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.existsByEmailIgnoreCase("bobby@x.com")).thenReturn(false);

        userService.update(user.getId(), new UpdateUserRequest(null, null, null, "  Bobby Tables ", "Bobby@X.com"));

        assertThat(user.getFullName()).isEqualTo("Bobby Tables");
        assertThat(user.getEmail()).isEqualTo("bobby@x.com");
    }

    @Test
    void updateRejectsEmailOwnedByAnotherUser() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Bob");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.existsByEmailIgnoreCase("taken@x.com")).thenReturn(true);

        assertThatThrownBy(() -> userService.update(user.getId(), new UpdateUserRequest(null, null, null, null, "taken@x.com")))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void adminAccountsCannotBeChangedAndAdminsCannotChangeThemselves() {
        User admin = Fixtures.user(acme, Role.ADMIN, "Root");
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));
        assertThatThrownBy(() -> userService.update(admin.getId(), new UpdateUserRequest(null, "INACTIVE", null)))
                .isInstanceOf(BadRequestException.class);

        User hr = Fixtures.user(acme, Role.HR, "Hana");
        when(userRepository.findById(hr.getId())).thenReturn(Optional.of(hr));
        assertThatThrownBy(() -> userService.update(hr.getId(), new UpdateUserRequest(null, "INACTIVE", null), hr.getId()))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void anotherAdminCannotBeRenamedButTheirEmailSwitchStillWorks() {
        User admin = Fixtures.user(acme, Role.ADMIN, "Root");
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));

        assertThatThrownBy(() -> userService.update(admin.getId(),
                new UpdateUserRequest(null, null, null, "Renamed", null, null, null), UUID.randomUUID()))
                .isInstanceOf(BadRequestException.class)
                .hasMessage("Admin accounts can't be changed here.");
        assertThatThrownBy(() -> userService.update(admin.getId(),
                new UpdateUserRequest(null, null, "Sales", null, null, null, null), UUID.randomUUID()))
                .isInstanceOf(BadRequestException.class);
        assertThat(admin.getFullName()).isEqualTo("Root");

        userService.update(admin.getId(), new UpdateUserRequest(null, null, null, null, null, null, false), UUID.randomUUID());
        assertThat(admin.isEmailSuppressed()).isTrue();
    }

    @Test
    void resendInviteOnlyForInvitedAccountsWithoutPassword() {
        User invited = Fixtures.user(acme, Role.EMPLOYEE, "Ivy");
        invited.setStatus(UserStatus.PENDING);
        invited.setPasswordHash(null);
        when(userRepository.findById(invited.getId())).thenReturn(Optional.of(invited));
        userService.resendInvite(invited.getId());
        verify(authService).sendInvite(invited);

        User active = Fixtures.user(acme, Role.EMPLOYEE, "Al");
        active.setStatus(UserStatus.ACTIVE);
        when(userRepository.findById(active.getId())).thenReturn(Optional.of(active));
        assertThatThrownBy(() -> userService.resendInvite(active.getId())).isInstanceOf(BadRequestException.class);
    }

    @Test
    void deleteRemovesEmployeeButNotSelfOrAdmin() {
        User emp = Fixtures.user(acme, Role.EMPLOYEE, "Eve");
        when(userRepository.findById(emp.getId())).thenReturn(Optional.of(emp));
        userService.delete(emp.getId(), UUID.randomUUID());
        verify(personalDataEraser).eraseTraces(emp);
        verify(userRepository).delete(emp);

        assertThatThrownBy(() -> userService.delete(emp.getId(), emp.getId())).isInstanceOf(BadRequestException.class);

        User admin = Fixtures.user(acme, Role.ADMIN, "Root");
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));
        assertThatThrownBy(() -> userService.delete(admin.getId(), UUID.randomUUID())).isInstanceOf(BadRequestException.class);
        verify(userRepository, never()).delete(admin);
        verify(personalDataEraser, never()).eraseTraces(admin);
    }

    @Test
    void movingAUserSwitchesCompanyClearsDepartmentAndRevokesSessions() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Mover");
        user.setDepartment(Fixtures.department(acme, "Sales"));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(companyService.requireById(beta.getId())).thenReturn(beta);

        userService.update(user.getId(), new UpdateUserRequest(null, null, null, null, null, beta.getId()));

        assertThat(user.getCompany()).isSameAs(beta);
        assertThat(user.getDepartment()).isNull();
        verify(sessionService).revokeAllForUser(eq(user),
                eq(com.viralgaraj.lms.domain.enums.SessionRevokeReason.ACCOUNT_CHANGED), any(), isNull());
    }

    @Test
    void movingWithADepartmentResolvesItInTheNewCompany() {
        User user = Fixtures.user(acme, Role.EMPLOYEE, "Mover");
        Department betaSales = Fixtures.department(beta, "Sales");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(companyService.requireById(beta.getId())).thenReturn(beta);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(beta, "Sales")).thenReturn(Optional.of(betaSales));

        userService.update(user.getId(), new UpdateUserRequest(null, null, "Sales", null, null, beta.getId()));

        assertThat(user.getDepartment()).isSameAs(betaSales);
    }

    @Test
    void cannotMoveAdminsSelfRequestsOrIntoInactiveCompanies() {
        User admin = Fixtures.user(acme, Role.ADMIN, "Root");
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));
        assertThatThrownBy(() -> userService.update(admin.getId(), new UpdateUserRequest(null, null, null, null, null, beta.getId())))
                .isInstanceOf(BadRequestException.class);
        User self = Fixtures.user(acme, Role.HR, "Hana");
        when(userRepository.findById(self.getId())).thenReturn(Optional.of(self));
        assertThatThrownBy(() -> userService.update(self.getId(), new UpdateUserRequest(null, null, null, null, null, beta.getId()), self.getId()))
                .isInstanceOf(BadRequestException.class);

        User req = Fixtures.user(acme, Role.EMPLOYEE, "Requester");
        req.setAwaitingApproval(true);
        when(userRepository.findById(req.getId())).thenReturn(Optional.of(req));
        assertThatThrownBy(() -> userService.update(req.getId(), new UpdateUserRequest(null, null, null, null, null, beta.getId())))
                .isInstanceOf(BadRequestException.class);

        User emp = Fixtures.user(acme, Role.EMPLOYEE, "Emp");
        when(userRepository.findById(emp.getId())).thenReturn(Optional.of(emp));
        beta.setActive(false);
        when(companyService.requireById(beta.getId())).thenReturn(beta);
        assertThatThrownBy(() -> userService.update(emp.getId(), new UpdateUserRequest(null, null, null, null, null, beta.getId())))
                .isInstanceOf(BadRequestException.class);
        assertThat(emp.getCompany()).isSameAs(acme);
    }

    @Test
    void updateThrowsWhenUserMissing() {
        UUID id = UUID.randomUUID();
        when(userRepository.findById(id)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> userService.update(id, new UpdateUserRequest("HR", null, null)))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
