package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.ScheduleDtos.EmployeeScheduleResponse;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.UserRepository;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ScheduleServiceTest {

    @Mock EmployeeScheduleRepository scheduleRepository;
    @Mock UserRepository userRepository;
    @Mock AuditService auditService;
    @Mock ProgressCalculationService progressCalculationService;
    @InjectMocks ScheduleService scheduleService;

    private final Company acme = Fixtures.company("Acme");
    private final Company beta = Fixtures.company("Beta");

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    @Test
    void hrListOnlyIncludesOwnCompanySchedules() {
        User mine = Fixtures.employee(acme, "Mine");
        User other = Fixtures.employee(beta, "Other");
        TestSecurity.asHr(acme.getId());
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE))
                .thenReturn(List.of(mine));
        when(scheduleRepository.findAll()).thenReturn(List.of(
                Fixtures.schedule(mine, LocalDate.of(2026, 1, 1)),
                Fixtures.schedule(other, LocalDate.of(2026, 1, 1))));

        List<EmployeeScheduleResponse> out = scheduleService.list();
        assertThat(out).singleElement().extracting(EmployeeScheduleResponse::employeeId)
                .isEqualTo(mine.getId().toString());
    }

    @Test
    void adminListReturnsEverySchedule() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "A");
        User b = Fixtures.employee(beta, "B");
        when(scheduleRepository.findAll()).thenReturn(List.of(
                Fixtures.schedule(a, LocalDate.now()), Fixtures.schedule(b, LocalDate.now())));
        assertThat(scheduleService.list()).hasSize(2);
    }

    @Test
    void getForEmployeeBlocksCrossCompany() {
        User other = Fixtures.employee(beta, "Other");
        TestSecurity.asHr(acme.getId());
        when(userRepository.findById(other.getId())).thenReturn(Optional.of(other));
        assertThatThrownBy(() -> scheduleService.getForEmployee(other.getId()))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void setStartDateBlocksCrossCompany() {
        User other = Fixtures.employee(beta, "Other");
        TestSecurity.asHr(acme.getId());
        when(userRepository.findById(other.getId())).thenReturn(Optional.of(other));
        assertThatThrownBy(() -> scheduleService.setStartDate(other.getId(), LocalDate.now(), null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void setStartDateCreatesScheduleWhenMissing() {
        User emp = Fixtures.employee(acme, "Emp");
        TestSecurity.asHr(acme.getId());
        when(userRepository.findById(emp.getId())).thenReturn(Optional.of(emp));
        when(scheduleRepository.findById(emp.getId())).thenReturn(Optional.empty());
        when(scheduleRepository.save(any())).thenAnswer(inv -> {   // JPA @MapsId populates userId
            EmployeeSchedule s = inv.getArgument(0);
            s.setUserId(emp.getId());
            return s;
        });

        LocalDate start = LocalDate.of(2026, 3, 1);
        Course first = Fixtures.course("first", 1, start, 2);
        when(progressCalculationService.prefetch(List.of(emp))).thenReturn(ProgressCalculationService.Batch.withFinishTimes(
                u -> start, u -> java.util.Map.of(), (c, companyId) -> c.getSections(), () -> List.of(first)));
        EmployeeScheduleResponse out = scheduleService.setStartDate(emp.getId(), start, null);
        assertThat(out.programStartDate()).isEqualTo(start);
        assertThat(out.seriesStarts()).containsExactly(java.util.Map.entry("first", start));
        verify(scheduleRepository).save(any(EmployeeSchedule.class));
    }

    @Test
    void withoutASetScheduleTheJoinDateStandsIn() {
        // The lesson gates fall back to the join date; the learner's page must get the same.
        User emp = Fixtures.employee(acme, "Emp");
        TestSecurity.asEmployee(emp.getId(), acme.getId());
        Course first = Fixtures.course("first", 1, emp.getJoinedAt(), 2);
        when(scheduleRepository.findById(emp.getId())).thenReturn(Optional.empty());
        when(userRepository.findById(emp.getId())).thenReturn(Optional.of(emp));
        when(progressCalculationService.prefetch(List.of(emp))).thenReturn(ProgressCalculationService.Batch.withFinishTimes(
                u -> u.getJoinedAt(), u -> java.util.Map.of(), (c, companyId) -> c.getSections(), () -> List.of(first)));

        EmployeeScheduleResponse out = scheduleService.getForEmployee(emp.getId());
        assertThat(out.programStartDate()).isEqualTo(emp.getJoinedAt());
        assertThat(out.hrSet()).isFalse();
        assertThat(out.seriesStarts()).containsEntry("first", emp.getJoinedAt());
    }

    @Test
    void adminCannotChangeAProgramStart() {
        User emp = Fixtures.employee(acme, "Emp");
        TestSecurity.asAdmin();
        assertThatThrownBy(() -> scheduleService.setStartDate(emp.getId(), LocalDate.now(), null))
                .isInstanceOf(AccessDeniedException.class);
        verify(scheduleRepository, org.mockito.Mockito.never()).save(any());
    }

    @Test
    void setStartDateThrowsWhenEmployeeMissing() {
        User emp = Fixtures.employee(acme, "Emp");
        TestSecurity.asHr(acme.getId());
        when(userRepository.findById(emp.getId())).thenReturn(Optional.empty());
        assertThatThrownBy(() -> scheduleService.setStartDate(emp.getId(), LocalDate.now(), null))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
