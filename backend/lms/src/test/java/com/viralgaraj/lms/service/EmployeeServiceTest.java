package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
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
import org.springframework.security.access.AccessDeniedException;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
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
    @InjectMocks EmployeeService employeeService;

    private final Company acme = Fixtures.company("Acme");
    private final Company beta = Fixtures.company("Beta");

    @AfterEach
    void clear() {
        TestSecurity.clear();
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

    @Test
    void adminCreateRequiresCompanyId() {
        TestSecurity.asAdmin();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        assertThatThrownBy(() -> employeeService.create(
                new CreateEmployeeRequest("A", "a@x.com", "Eng", LocalDate.now(), null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void adminCreateAutoCreatesDepartmentWhenMissing() {
        TestSecurity.asAdmin();
        stubSummarize();
        when(userRepository.existsByEmailIgnoreCase(any())).thenReturn(false);
        when(companyService.requireById(beta.getId())).thenReturn(beta);
        when(departmentRepository.findByCompanyAndNameIgnoreCase(beta, "NewDept")).thenReturn(Optional.empty());
        when(departmentRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.save(any())).thenAnswer(inv -> { User u = inv.getArgument(0); u.setId(UUID.randomUUID()); return u; });

        employeeService.create(new CreateEmployeeRequest("A", "a@x.com", "NewDept", LocalDate.now(), beta.getId()));
        verify(departmentRepository).save(any(Department.class));
    }
}
