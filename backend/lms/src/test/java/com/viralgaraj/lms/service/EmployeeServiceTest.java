package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.EmployeeDtos;
import com.viralgaraj.lms.dto.EmployeeDtos.BulkImportResponse;
import com.viralgaraj.lms.dto.EmployeeDtos.CreateEmployeeRequest;
import com.viralgaraj.lms.dto.EmployeeDtos.EmployeeResponse;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.service.ProgressCalculationService.EmployeeSummaryView;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EmployeeServiceTest {

    @Mock UserRepository userRepository;
    @Mock CourseRepository courseRepository;
    @Mock DepartmentRepository departmentRepository;
    @Mock ProgressCalculationService progressCalculationService;
    @Mock CompanyService companyService;
    @Mock EmployeeScheduleRepository scheduleRepository;
    @Mock AuthService authService;
    @Mock SessionService sessionService;
    @Mock DepartmentProvisioner departmentProvisioner;
    @Mock AuditService auditService;
    @Mock SeatService seatService;
    @Mock com.viralgaraj.lms.service.privacy.PersonalDataEraser personalDataEraser;
    @InjectMocks EmployeeService employeeService;

    private final Company acme = Fixtures.company("Acme");
    private final Company beta = Fixtures.company("Beta");

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    @org.junit.jupiter.api.BeforeEach
    void batchProgress() {
        lenient().when(progressCalculationService.prefetch(any())).thenAnswer(inv -> ProgressCalculationService.Batch.of(
                User::getJoinedAt, u -> java.util.Set.of(), (course, companyId) -> course.getSections()));
        lenient().when(progressCalculationService.summarize(any(), any(), any(), any())).thenAnswer(inv ->
                progressCalculationService.summarize((User) inv.getArgument(0), inv.getArgument(1), inv.getArgument(2)));
    }

    private void stubSummarize() {
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of());
        lenient().when(progressCalculationService.summarize(any(), any(), any()))
                .thenAnswer(inv -> new EmployeeSummaryView(inv.getArgument(0), List.of(), 0, 0, "on-pace"));
    }

    @Test
    void hrListsOnlyOwnCompanyEmployees() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE))
                .thenReturn(List.of(Fixtures.employee(acme, "Alice")));

        List<EmployeeResponse> out = employeeService.list(null);
        assertThat(out).extracting(EmployeeResponse::companyName).containsExactly("Acme");
    }

    @Test
    void adminListsAllEmployees() {
        TestSecurity.asAdmin();
        stubSummarize();
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE))
                .thenReturn(List.of(Fixtures.employee(acme, "Alice"), Fixtures.employee(beta, "Bob")));
        assertThat(employeeService.list(null)).hasSize(2);
    }

    /** Summaries keyed by name, so a test can say who is overdue or ahead. */
    private void stubSummaries(java.util.Map<String, EmployeeSummaryView> byName) {
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of());
        lenient().when(progressCalculationService.summarize(any(), any(), any())).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            EmployeeSummaryView v = byName.get(u.getFullName());
            return v != null ? new EmployeeSummaryView(u, List.of(), v.overallPercent(), v.totalOverdue(), v.status())
                    : new EmployeeSummaryView(u, List.of(), 0, 0, "on-pace");
        });
    }

    private static EmployeeSummaryView view(int percent, int overdue, String status) {
        return new EmployeeSummaryView(null, List.of(), percent, overdue, status);
    }

    @Test
    @SuppressWarnings("unchecked")
    void pageSortsByMostOverdueKeepingNameOrderForTiesAndSlices() {
        TestSecurity.asHr(acme.getId());
        User alice = Fixtures.employee(acme, "Alice");
        User bob = Fixtures.employee(acme, "Bob");
        User cara = Fixtures.employee(acme, "Cara");
        stubSummaries(java.util.Map.of("Bob", view(10, 3, "at-risk"), "Cara", view(20, 3, "at-risk"), "Alice", view(90, 0, "on-pace")));
        when(userRepository.findAll(any(org.springframework.data.jpa.domain.Specification.class), any(org.springframework.data.domain.Sort.class)))
                .thenReturn(List.of(alice, bob, cara));

        EmployeeDtos.EmployeePage out = employeeService.page(
                new EmployeeService.EmployeePageQuery(null, EmployeeService.EmployeeTab.ALL, null, null, EmployeeService.EmployeeSort.OVERDUE), 0, 2);

        assertThat(out.items()).extracting(EmployeeResponse::fullName).containsExactly("Bob", "Cara");
        assertThat(out.total()).isEqualTo(3);
        assertThat(out.size()).isEqualTo(2);
        EmployeeDtos.EmployeePage second = employeeService.page(
                new EmployeeService.EmployeePageQuery(null, EmployeeService.EmployeeTab.ALL, null, null, EmployeeService.EmployeeSort.OVERDUE), 1, 2);
        assertThat(second.items()).extracting(EmployeeResponse::fullName).containsExactly("Alice");
    }

    @Test
    @SuppressWarnings("unchecked")
    void pageSortsByProgressHighestFirst() {
        TestSecurity.asHr(acme.getId());
        User alice = Fixtures.employee(acme, "Alice");
        User bob = Fixtures.employee(acme, "Bob");
        stubSummaries(java.util.Map.of("Alice", view(10, 0, "on-pace"), "Bob", view(80, 0, "on-pace")));
        when(userRepository.findAll(any(org.springframework.data.jpa.domain.Specification.class), any(org.springframework.data.domain.Sort.class)))
                .thenReturn(List.of(alice, bob));

        EmployeeDtos.EmployeePage out = employeeService.page(
                new EmployeeService.EmployeePageQuery(null, null, null, null, EmployeeService.EmployeeSort.PROGRESS), 0, 25);

        assertThat(out.items()).extracting(EmployeeResponse::fullName).containsExactly("Bob", "Alice");
    }

    @Test
    @SuppressWarnings("unchecked")
    void pageByNamePagesInTheDatabaseAndCapsTheSize() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        User alice = Fixtures.employee(acme, "Alice");
        org.mockito.ArgumentCaptor<org.springframework.data.domain.Pageable> pageable =
                org.mockito.ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        when(userRepository.findAll(any(org.springframework.data.jpa.domain.Specification.class), pageable.capture()))
                .thenAnswer(inv -> new org.springframework.data.domain.PageImpl<>(List.of(alice), inv.getArgument(1), 141));

        EmployeeDtos.EmployeePage out = employeeService.page(
                new EmployeeService.EmployeePageQuery(null, null, null, null, EmployeeService.EmployeeSort.NAME), 0, 500);

        assertThat(pageable.getValue().getPageSize()).isEqualTo(100);
        assertThat(pageable.getValue().getPageNumber()).isZero();
        assertThat(pageable.getValue().getSort().getOrderFor("fullName")).isNotNull();
        assertThat(out.total()).isEqualTo(141);
        assertThat(out.items()).extracting(EmployeeResponse::fullName).containsExactly("Alice");
        verify(userRepository, never()).findAll(any(org.springframework.data.jpa.domain.Specification.class),
                any(org.springframework.data.domain.Sort.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void pageCountsTabsAndAtRiskForTheCallersOwnCompanyOnly() {
        TestSecurity.asHr(acme.getId());
        User late = Fixtures.employee(acme, "Late");
        User fine = Fixtures.employee(acme, "Fine");
        User requester = Fixtures.employee(acme, "Requester");
        requester.setAwaitingApproval(true);
        stubSummaries(java.util.Map.of("Late", view(5, 4, "at-risk"), "Requester", view(0, 9, "at-risk")));
        when(userRepository.findAll(any(org.springframework.data.jpa.domain.Specification.class), any(org.springframework.data.domain.Pageable.class)))
                .thenAnswer(inv -> new org.springframework.data.domain.PageImpl<>(List.of(), inv.getArgument(1), 0));
        when(userRepository.countEmployeesByStatusAndApproval(acme.getId())).thenReturn(List.of(
                new Object[]{UserStatus.ACTIVE, false, 7L}, new Object[]{UserStatus.PENDING, false, 2L},
                new Object[]{UserStatus.INACTIVE, false, 1L}, new Object[]{UserStatus.PENDING, true, 3L}));
        when(userRepository.employeeDepartmentNames(acme.getId())).thenReturn(List.of("Ops", "Sales"));
        when(userRepository.findByCompany_IdAndRoleAndStatus(acme.getId(), Role.EMPLOYEE, UserStatus.ACTIVE))
                .thenReturn(List.of(late, fine, requester));

        // An HR user can't widen the scope by naming another company.
        EmployeeDtos.EmployeePage out = employeeService.page(
                new EmployeeService.EmployeePageQuery(null, null, null, beta.getId(), EmployeeService.EmployeeSort.NAME), 0, 25);

        assertThat(out.counts()).containsEntry("ALL", 10L).containsEntry("ACTIVE", 7L).containsEntry("PENDING", 2L)
                .containsEntry("INACTIVE", 1L).containsEntry("REQUESTS", 3L);
        assertThat(out.atRisk()).isEqualTo(1);
        assertThat(out.departments()).containsExactly("Ops", "Sales");
        verify(userRepository, never()).countEmployeesByStatusAndApproval(beta.getId());
    }

    @Test
    void getBlocksCrossCompanyAccess() {
        TestSecurity.asHr(acme.getId());
        User bob = Fixtures.employee(beta, "Bob");
        when(userRepository.findById(bob.getId())).thenReturn(Optional.of(bob));
        assertThatThrownBy(() -> employeeService.get(bob.getId())).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void getAllowsSameCompany() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        User alice = Fixtures.employee(acme, "Alice");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));
        assertThat(employeeService.get(alice.getId()).fullName()).isEqualTo("Alice");
    }

    @Test
    void listFlagsAwaitingApprovalRequests() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        User requester = Fixtures.employee(acme, "Requester");
        requester.setAwaitingApproval(true);
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE))
                .thenReturn(List.of(requester));

        assertThat(employeeService.list(null)).extracting(EmployeeResponse::awaitingApproval).containsExactly(true);
    }

    @Test
    void createRejectsDuplicateEmail() {
        TestSecurity.asHr(acme.getId());
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(true);
        assertThatThrownBy(() -> employeeService.create(
                new CreateEmployeeRequest("A", "a@x.com", "Eng", LocalDate.now(), null)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void hrCreateUsesOwnCompanyAndSchedulesAndInvites() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Eng"))
                .thenReturn(Optional.of(Fixtures.department(acme, "Eng")));
        when(userRepository.save(any())).thenAnswer(inv -> { User u = inv.getArgument(0); u.setId(UUID.randomUUID()); return u; });

        EmployeeResponse out = employeeService.create(
                new CreateEmployeeRequest("New Hire", "nh@x.com", "Eng", LocalDate.of(2026, 1, 1), beta.getId()));

        // HR ignores the supplied companyId (beta) and uses their own (acme).
        assertThat(out.companyName()).isEqualTo("Acme");
        verify(scheduleRepository).save(any());
        verify(authService).sendInvite(any(User.class));
    }

    private EmployeeSchedule createAndCaptureSchedule(Company company, CreateEmployeeRequest req) {
        stubSummarize();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(company.getId())).thenReturn(company);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(company, "Eng"))
                .thenReturn(Optional.of(Fixtures.department(company, "Eng")));
        when(userRepository.save(any())).thenAnswer(inv -> { User u = inv.getArgument(0); u.setId(UUID.randomUUID()); return u; });
        employeeService.create(req);
        org.mockito.ArgumentCaptor<EmployeeSchedule> saved = org.mockito.ArgumentCaptor.forClass(EmployeeSchedule.class);
        verify(scheduleRepository).save(saved.capture());
        return saved.getValue();
    }

    @Test
    void anOldJoinedDateDoesNotBackdateTheProgramStart() {
        // Joined years ago: their first series still opens today, so nothing is overdue on day one.
        TestSecurity.asHr(acme.getId());
        EmployeeSchedule schedule = createAndCaptureSchedule(acme,
                new CreateEmployeeRequest("New Hire", "nh@x.com", "Eng", LocalDate.of(2019, 5, 1), null));
        assertThat(schedule.getProgramStartDate()).isEqualTo(LocalDate.now());
    }

    @Test
    void hrSetsTheProgramStartSeparatelyFromTheJoinedDate() {
        TestSecurity.asHr(acme.getId());
        LocalDate start = LocalDate.now().plusDays(7);
        EmployeeSchedule schedule = createAndCaptureSchedule(acme,
                new CreateEmployeeRequest("New Hire", "nh@x.com", "Eng", LocalDate.of(2019, 5, 1), null, start));
        assertThat(schedule.getProgramStartDate()).isEqualTo(start);
        assertThat(schedule.getUser().getJoinedAt()).isEqualTo(LocalDate.of(2019, 5, 1));
    }

    @Test
    void adminCannotSetAProgramStart() {
        TestSecurity.asAdmin();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(beta.getId())).thenReturn(beta);
        lenient().when(departmentRepository.findByCompanyAndNameIgnoreCase(beta, "Eng"))
                .thenReturn(Optional.of(Fixtures.department(beta, "Eng")));
        assertThatThrownBy(() -> employeeService.create(new CreateEmployeeRequest(
                "A", "a@x.com", "Eng", LocalDate.now(), beta.getId(), LocalDate.now().plusDays(3))))
                .isInstanceOf(AccessDeniedException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void adminCreatedEmployeesStartToday() {
        TestSecurity.asAdmin();
        EmployeeSchedule schedule = createAndCaptureSchedule(beta,
                new CreateEmployeeRequest("A", "a@x.com", "Eng", LocalDate.of(2024, 2, 1), beta.getId()));
        assertThat(schedule.getProgramStartDate()).isEqualTo(LocalDate.now());
    }

    @Test
    void adminCreateRequiresCompanyId() {
        TestSecurity.asAdmin();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        assertThatThrownBy(() -> employeeService.create(
                new CreateEmployeeRequest("A", "a@x.com", "Eng", LocalDate.now(), null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void createRejectsADepartmentTheCompanyDoesNotHave() {
        TestSecurity.asAdmin();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(beta.getId())).thenReturn(beta);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(beta, "NewDept")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> employeeService.create(
                new CreateEmployeeRequest("A", "a@x.com", "NewDept", LocalDate.now(), beta.getId())))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("isn't a department of");
        verify(departmentRepository, never()).save(any(Department.class));
        verify(userRepository, never()).save(any());
    }

    @Test
    void createRejectsAStartDateMoreThanAYearAhead() {
        TestSecurity.asAdmin();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(beta.getId())).thenReturn(beta);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(beta, "Sales"))
                .thenReturn(Optional.of(Department.builder().company(beta).name("Sales").build()));

        assertThatThrownBy(() -> employeeService.create(
                new CreateEmployeeRequest("A", "a@x.com", "Sales", LocalDate.now().plusYears(4), beta.getId())))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("12 months in the future");
        verify(userRepository, never()).save(any());
    }

    private static MultipartFile csv(String content) {
        return new MockMultipartFile("file", "employees.csv", "text/csv", content.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void bulkImportRequiresCompanyForAdmin() {
        TestSecurity.asAdmin();
        assertThatThrownBy(() -> employeeService.bulkImport(csv("fullName,email,department\n"), null))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void bulkImportCreatesValidRowsAndSkipsInvalidOnes() {
        TestSecurity.asHr(acme.getId());
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Eng"))
                .thenReturn(Optional.of(Fixtures.department(acme, "Eng")));
        when(userRepository.existsByEmailIgnoreCase("existing@acme.com")).thenReturn(true);
        when(userRepository.existsByEmailIgnoreCase("new.hire@acme.com")).thenReturn(false);
        when(userRepository.saveAll(any())).thenAnswer(inv -> {
            List<User> users = inv.getArgument(0);
            users.forEach(u -> u.setId(UUID.randomUUID()));
            return users;
        });

        String content = "fullName,email,department,joinedAt\n"
                + "New Hire,New.Hire@Acme.com,Eng,2026-01-15\n"      // valid (mixed-case email normalized)
                + ",noemail@acme.com,Eng,\n"                         // missing full name
                + "Existing,existing@acme.com,Eng,\n"                // already exists
                + "Bad Date,bad.date@acme.com,Eng,not-a-date\n";     // invalid date

        BulkImportResponse res = employeeService.bulkImport(csv(content), null);

        assertThat(res.created()).isEqualTo(1);
        assertThat(res.skipped()).isEqualTo(3);
        assertThat(res.rows()).hasSize(4);
        assertThat(res.rows().get(0).created()).isTrue();
        assertThat(res.rows().get(0).email()).isEqualTo("new.hire@acme.com");
        assertThat(res.rows().get(1).reason()).isEqualTo("Missing full name");
        assertThat(res.rows().get(2).reason()).isEqualTo("An account with this email already exists");
        assertThat(res.rows().get(3).reason()).contains("Joined date");

        verify(scheduleRepository, times(1)).save(any());
        verify(authService, times(1)).sendInvite(any(User.class));
    }

    @Test
    void bulkImportRejectsDuplicateEmailWithinSameFile() {
        TestSecurity.asHr(acme.getId());
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Eng"))
                .thenReturn(Optional.of(Fixtures.department(acme, "Eng")));
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(userRepository.saveAll(any())).thenAnswer(inv -> {
            List<User> users = inv.getArgument(0);
            users.forEach(u -> u.setId(UUID.randomUUID()));
            return users;
        });

        String content = "fullName,email,department\n"
                + "First,dupe@acme.com,Eng\n"
                + "Second,DUPE@acme.com,Eng\n";

        BulkImportResponse res = employeeService.bulkImport(csv(content), null);

        assertThat(res.created()).isEqualTo(1);
        assertThat(res.rows().get(1).reason()).isEqualTo("Duplicate email within this file");
    }

    @Test
    void bulkImportRejectsMissingRequiredColumns() {
        TestSecurity.asHr(acme.getId());
        assertThatThrownBy(() -> employeeService.bulkImport(csv("fullName,email\nA,a@acme.com\n"), null))
                .isInstanceOf(BadRequestException.class);
        verify(userRepository, never()).saveAll(any());
    }

    @Test
    void bulkImportReadsSpreadsheetStyleHeadersAndDates() {
        TestSecurity.asHr(acme.getId());
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(any(), any())).thenReturn(Optional.empty());
        when(departmentProvisioner.addByName(any(), any())).thenAnswer(inv -> Fixtures.department(acme, inv.getArgument(1)));
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(userRepository.saveAll(any())).thenAnswer(inv -> {
            List<User> users = inv.getArgument(0);
            users.forEach(u -> u.setId(UUID.randomUUID()));
            return users;
        });

        // Excel "CSV UTF-8": BOM, friendly headers, day-first dates (proved by 25/08), a blank row.
        String content = "\uFEFFName,Email Address,Dept,Date Joined\n"
                + "Ann One,ann@acme.com,Engineering,25/08/2025\n"
                + "Ben Two,ben@acme.com,Engineering,03/04/2025\n"
                + ",,,\n"
                + "Cal Three,cal@acme.com,Finance,15-Sep-2024\n"
                + "Dee Four,dee@acme.com,Finance,2025-01-15\n";

        BulkImportResponse res = employeeService.bulkImport(csv(content), null);

        assertThat(res.created()).isEqualTo(4);
        org.mockito.ArgumentCaptor<List<User>> saved = org.mockito.ArgumentCaptor.forClass(List.class);
        verify(userRepository).saveAll(saved.capture());
        assertThat(saved.getValue()).extracting(User::getJoinedAt).containsExactly(
                LocalDate.of(2025, 8, 25), LocalDate.of(2025, 4, 3), LocalDate.of(2024, 9, 15), LocalDate.of(2025, 1, 15));
        // One department per distinct name, even across rows.
        verify(departmentProvisioner, times(2)).addByName(any(), any());
    }

    @Test
    void bulkImportRejectsDatesItCannotReadSafely() {
        TestSecurity.asHr(acme.getId());
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(userRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        String content = "fullName,email,department,joinedAt\n"
                + "Amb,amb@acme.com,Eng,03/04/2025\n"   // can't tell 3 April from 4 March
                + "Bad,bad@acme.com,Eng,2025-02-31\n"   // no such day
                + "Far,far@acme.com,Eng,2099-01-01\n";  // implausible

        BulkImportResponse res = employeeService.bulkImport(csv(content), null);

        assertThat(res.created()).isZero();
        assertThat(res.rows().get(0).reason()).contains("Ambiguous");
        assertThat(res.rows().get(1).reason()).contains("Invalid date");
        assertThat(res.rows().get(2).reason()).contains("looks wrong");
    }

    @Test
    void setStatusDeactivatesEmployeeInOwnCompany() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        User alice = Fixtures.employee(acme, "Alice");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));

        EmployeeResponse out = employeeService.setStatus(alice.getId(), "INACTIVE");

        assertThat(out.status()).isEqualTo("INACTIVE");
        assertThat(alice.getStatus()).isEqualTo(UserStatus.INACTIVE);
        // Deactivation signs the employee out everywhere, not at token expiry.
        verify(sessionService).revokeAllForUser(eq(alice),
                eq(com.viralgaraj.lms.domain.enums.SessionRevokeReason.ACCOUNT_CHANGED), any(), isNull());
    }

    @Test
    void reactivatingKeepsTheSeatTheEmployeeAlreadyHolds() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        User alice = Fixtures.employee(acme, "Alice");
        alice.setStatus(UserStatus.INACTIVE);
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));

        employeeService.setStatus(alice.getId(), "ACTIVE");

        assertThat(alice.getStatus()).isEqualTo(UserStatus.ACTIVE);
        // Deactivated employees still count against the limit, so no new seat is reserved.
        verifyNoInteractions(seatService);
    }

    @Test
    void hrCanRenameAndMoveAnEmployeeOfTheirCompany() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        User alice = Fixtures.employee(acme, "Alice");
        com.viralgaraj.lms.domain.Department finance = Fixtures.department(acme, "Finance");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "finance")).thenReturn(Optional.of(finance));

        employeeService.update(alice.getId(), new EmployeeDtos.UpdateEmployeeRequest("  Alice Perera  ", "finance"));

        assertThat(alice.getFullName()).isEqualTo("Alice Perera");
        assertThat(alice.getDepartment()).isSameAs(finance);
    }

    @Test
    void hrCanCorrectTheJoinedDate() {
        TestSecurity.asHr(acme.getId());
        stubSummarize();
        User alice = Fixtures.employee(acme, "Alice");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));

        employeeService.update(alice.getId(), new EmployeeDtos.UpdateEmployeeRequest(null, null, LocalDate.of(2021, 3, 4)));

        assertThat(alice.getJoinedAt()).isEqualTo(LocalDate.of(2021, 3, 4));
        verify(scheduleRepository, never()).save(any()); // the learning schedule doesn't move
    }

    @Test
    void adminCannotChangeTheJoinedDate() {
        TestSecurity.asAdmin();
        User alice = Fixtures.employee(acme, "Alice");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));
        LocalDate before = alice.getJoinedAt();

        assertThatThrownBy(() -> employeeService.update(alice.getId(),
                new EmployeeDtos.UpdateEmployeeRequest(null, null, before.minusYears(1))))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(alice.getJoinedAt()).isEqualTo(before);
    }

    @Test
    void hrCannotEditAnotherCompanysEmployee() {
        TestSecurity.asHr(acme.getId());
        User bob = Fixtures.employee(beta, "Bob");
        when(userRepository.findById(bob.getId())).thenReturn(Optional.of(bob));
        assertThatThrownBy(() -> employeeService.update(bob.getId(), new EmployeeDtos.UpdateEmployeeRequest("Robert", null)))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(bob.getFullName()).isEqualTo("Bob");
    }

    @Test
    void editRejectsADepartmentFromOutsideTheCompany() {
        TestSecurity.asHr(acme.getId());
        User alice = Fixtures.employee(acme, "Alice");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));
        when(departmentRepository.findByCompanyAndNameIgnoreCase(acme, "Sales")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> employeeService.update(alice.getId(), new EmployeeDtos.UpdateEmployeeRequest(null, "Sales")))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("isn't a department of Acme");
    }

    @Test
    void setStatusRejectsCrossCompanyEmployee() {
        TestSecurity.asHr(acme.getId());
        User bob = Fixtures.employee(beta, "Bob");
        when(userRepository.findById(bob.getId())).thenReturn(Optional.of(bob));
        assertThatThrownBy(() -> employeeService.setStatus(bob.getId(), "INACTIVE"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void setStatusRejectsActivatingPendingEmployee() {
        TestSecurity.asHr(acme.getId());
        User alice = Fixtures.employee(acme, "Alice");
        alice.setStatus(UserStatus.PENDING);
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));
        assertThatThrownBy(() -> employeeService.setStatus(alice.getId(), "ACTIVE"))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void setStatusRejectsNonEmployeeTarget() {
        TestSecurity.asHr(acme.getId());
        User hrPeer = Fixtures.user(acme, Role.HR, "HR Peer");
        when(userRepository.findById(hrPeer.getId())).thenReturn(Optional.of(hrPeer));
        assertThatThrownBy(() -> employeeService.setStatus(hrPeer.getId(), "INACTIVE"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void resendInviteSendsWhenPendingWithNoPassword() {
        TestSecurity.asHr(acme.getId());
        User alice = Fixtures.employee(acme, "Alice");
        alice.setStatus(UserStatus.PENDING);
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));

        employeeService.resendInvite(alice.getId());

        verify(authService).sendInvite(alice);
    }

    @Test
    void setStatusRejectsAwaitingApprovalRequest() {
        TestSecurity.asHr(acme.getId());
        User pending = Fixtures.employee(acme, "Pending Guy");
        pending.setAwaitingApproval(true);
        when(userRepository.findById(pending.getId())).thenReturn(Optional.of(pending));
        assertThatThrownBy(() -> employeeService.setStatus(pending.getId(), "INACTIVE"))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void resendInviteRejectsAwaitingApprovalRequest() {
        TestSecurity.asHr(acme.getId());
        User pending = Fixtures.employee(acme, "Pending Guy");
        pending.setAwaitingApproval(true);
        when(userRepository.findById(pending.getId())).thenReturn(Optional.of(pending));
        assertThatThrownBy(() -> employeeService.resendInvite(pending.getId()))
                .isInstanceOf(BadRequestException.class);
        verify(authService, never()).sendInvite(any());
    }

    @Test
    void resendInviteRejectsWhenPasswordAlreadySet() {
        TestSecurity.asHr(acme.getId());
        User alice = Fixtures.employee(acme, "Alice");
        alice.setStatus(UserStatus.PENDING);
        alice.setPasswordHash("hash");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));

        assertThatThrownBy(() -> employeeService.resendInvite(alice.getId()))
                .isInstanceOf(BadRequestException.class);
        verify(authService, never()).sendInvite(any());
    }

    @Test
    void removeDeletesEmployeeInOwnCompany() {
        TestSecurity.asHr(acme.getId());
        User alice = Fixtures.employee(acme, "Alice");
        when(userRepository.findById(alice.getId())).thenReturn(Optional.of(alice));

        employeeService.remove(alice.getId());

        verify(personalDataEraser).eraseTraces(alice);
        verify(userRepository).delete(alice);
    }

    @Test
    void removeRejectsCrossCompanyEmployee() {
        TestSecurity.asHr(acme.getId());
        User bob = Fixtures.employee(beta, "Bob");
        when(userRepository.findById(bob.getId())).thenReturn(Optional.of(bob));
        assertThatThrownBy(() -> employeeService.remove(bob.getId()))
                .isInstanceOf(AccessDeniedException.class);
        verify(userRepository, never()).delete(any(com.viralgaraj.lms.domain.User.class));
        verify(personalDataEraser, never()).eraseTraces(any(com.viralgaraj.lms.domain.User.class));
    }
}
