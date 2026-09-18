package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.EmployeeDtos.CreateEmployeeRequest;
import com.viralgaraj.lms.dto.EmployeeDtos.EmployeeResponse;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class EmployeeService {

    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final DepartmentRepository departmentRepository;
    private final ProgressCalculationService progressCalculationService;
    private final CompanyService companyService;
    private final EmployeeScheduleRepository scheduleRepository;
    private final AuthService authService;

    /**
     * Company-scoped roster. ADMIN sees all companies (or the one passed in
     * {@code companyId}); HR/EMPLOYEE are forced to their own company.
     */
    @Transactional(readOnly = true)
    public List<EmployeeResponse> list(UUID companyId) {
        List<Course> courses = courseRepository.findAllByOrderByPhaseAsc();
        LocalDate today = LocalDate.now();
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        List<User> employees = scope == null
                ? userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)
                : userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(scope, Role.EMPLOYEE);
        return employees.stream().map(u -> toResponse(u, courses, today)).toList();
    }

    @Transactional(readOnly = true)
    public EmployeeResponse get(UUID id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Employee", id));
        // A non-admin may only view employees in their own company.
        SecurityUtils.assertSameCompanyOrAdmin(user.getCompany() != null ? user.getCompany().getId() : null);
        return toResponse(user, courseRepository.findAllByOrderByPhaseAsc(), LocalDate.now());
    }

    @Transactional
    public EmployeeResponse create(CreateEmployeeRequest req) {
        if (userRepository.existsByEmailIgnoreCase(req.email())) {
            throw new ConflictException("A user with this email already exists: " + req.email());
        }
        // HR always creates within their own company; ADMIN must name the target.
        UUID companyId = SecurityUtils.isAdmin()
                ? req.companyId()
                : SecurityUtils.currentPrincipal().companyId();
        if (companyId == null) {
            throw new BadRequestException("A company is required to create an employee.");
        }
        Company company = companyService.requireById(companyId);
        Department department = departmentRepository
                .findByCompanyAndNameIgnoreCase(company, req.department())
                .orElseGet(() -> departmentRepository.save(
                        Department.builder().company(company).name(req.department().trim()).build()));

        User user = User.builder()
                .company(company)
                .email(req.email().toLowerCase())
                .fullName(req.fullName())
                .role(Role.EMPLOYEE)
                .status(UserStatus.PENDING)
                .department(department)
                .joinedAt(req.joinedAt())
                .build();
        User saved = userRepository.save(user);
        // New hires start their video drip from their join date: lesson 1 is
        // available immediately, later lessons unlock on the release schedule.
        scheduleRepository.save(EmployeeSchedule.builder()
                .user(saved)
                .programStartDate(saved.getJoinedAt())
                .build());
        // New hire is PENDING with no password — email an invite to set one.
        authService.sendInvite(saved);
        return toResponse(saved, courseRepository.findAllByOrderByPhaseAsc(), LocalDate.now());
    }

    private EmployeeResponse toResponse(User user, List<Course> courses, LocalDate today) {
        ProgressCalculationService.EmployeeSummaryView summary =
                progressCalculationService.summarize(user, courses, today);
        Map<String, Integer> completedByCourseSlug = new LinkedHashMap<>();
        summary.perCourse().forEach(pc -> completedByCourseSlug.put(pc.courseSlug(), pc.completed()));
        Company company = user.getCompany();
        return new EmployeeResponse(
                user.getId().toString(),
                user.getFullName(),
                user.getEmail(),
                user.getDepartment() != null ? user.getDepartment().getName() : null,
                company != null ? company.getId().toString() : null,
                company != null ? company.getName() : null,
                user.getJoinedAt(),
                completedByCourseSlug);
    }
}
