package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.ScheduleDtos.EmployeeScheduleResponse;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ScheduleService {

    private final EmployeeScheduleRepository scheduleRepository;
    private final UserRepository userRepository;
    private final AuditService auditService;
    private final ProgressCalculationService progressCalculationService;

    @Transactional(readOnly = true)
    public List<EmployeeScheduleResponse> list() {
        // Scope to the caller's company (ADMIN sees all).
        UUID scope = SecurityUtils.resolveCompanyScope(null);
        Set<UUID> allowedIds = scope == null ? null
                : userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(scope, Role.EMPLOYEE)
                        .stream().map(User::getId).collect(Collectors.toSet());
        return scheduleRepository.findAll().stream()
                .filter(s -> allowedIds == null || allowedIds.contains(s.getUserId()))
                .map(s -> new EmployeeScheduleResponse(s.getUserId().toString(), s.getProgramStartDate(), null, true))
                .toList();
    }

    /**
     * The employee's schedule. Without one set, their join date stands in (as it does for
     * the lesson gates), so the learner's pages always agree with what the server allows.
     */
    @Transactional(readOnly = true)
    public EmployeeScheduleResponse getForEmployee(UUID employeeId) {
        assertEmployeeInScope(employeeId);
        return scheduleRepository.findById(employeeId)
                .map(this::toResponse)
                .orElseGet(() -> userRepository.findById(employeeId)
                        .filter(u -> u.getRole() == Role.EMPLOYEE)
                        .map(u -> new EmployeeScheduleResponse(u.getId().toString(), u.getJoinedAt(),
                                progressCalculationService.prefetch(List.of(u)).openSeriesStarts(u), false))
                        .orElse(null));
    }

    @Transactional
    public EmployeeScheduleResponse setStartDate(UUID employeeId, LocalDate programStartDate, UUID setById) {
        if (SecurityUtils.currentPrincipal().role() != Role.HR) {
            throw new org.springframework.security.access.AccessDeniedException("Only HR can change a program start date.");
        }
        User employee = userRepository.findById(employeeId)
                .orElseThrow(() -> ResourceNotFoundException.of("Employee", employeeId));
        // HR may only touch employees in their own company.
        SecurityUtils.assertSameCompanyOrAdmin(
                employee.getCompany() != null ? employee.getCompany().getId() : null);

        String dateProblem = StartDates.problem(programStartDate, LocalDate.now());
        if (dateProblem != null) {
            throw new BadRequestException("The program start date " + dateProblem + ".");
        }

        EmployeeSchedule schedule = scheduleRepository.findById(employeeId)
                .orElseGet(() -> EmployeeSchedule.builder().user(employee).build());
        LocalDate before = schedule.getProgramStartDate() != null ? schedule.getProgramStartDate() : employee.getJoinedAt();
        schedule.setProgramStartDate(programStartDate);
        if (!programStartDate.equals(before)) {
            auditService.record(AuditAction.PROGRAM_START_CHANGED, AuditService.Target.employee(employee),
                    "Moved " + employee.getFullName() + "'s program start to " + programStartDate,
                    AuditService.Details.create().change("Program start", before, programStartDate));
        }
        if (setById != null) {
            userRepository.findById(setById).ifPresent(schedule::setSetBy);
        }
        EmployeeSchedule saved = scheduleRepository.save(schedule);
        return toResponse(saved);
    }

    private EmployeeScheduleResponse toResponse(EmployeeSchedule schedule) {
        Map<String, LocalDate> seriesStarts = userRepository.findById(schedule.getUserId())
                .map(u -> progressCalculationService.prefetch(List.of(u)).openSeriesStarts(u))
                .orElse(Map.of());
        return new EmployeeScheduleResponse(schedule.getUserId().toString(), schedule.getProgramStartDate(), seriesStarts, true);
    }

    /** An employee may read only their own schedule; HR only schedules in their own company. */
    private void assertEmployeeInScope(UUID employeeId) {
        if (SecurityUtils.isAdmin()) {
            return;
        }
        var me = SecurityUtils.currentPrincipal();
        if (me.role() == Role.EMPLOYEE) {
            if (!me.userId().equals(employeeId)) {
                throw new org.springframework.security.access.AccessDeniedException("You can only see your own schedule");
            }
            return;
        }
        User employee = userRepository.findById(employeeId)
                .orElseThrow(() -> ResourceNotFoundException.of("Employee", employeeId));
        SecurityUtils.assertSameCompanyOrAdmin(
                employee.getCompany() != null ? employee.getCompany().getId() : null);
    }
}
