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
import com.viralgaraj.lms.dto.EmployeeDtos.BulkImportResponse;
import com.viralgaraj.lms.dto.EmployeeDtos.BulkImportRowResult;
import com.viralgaraj.lms.dto.EmployeeDtos.CreateEmployeeRequest;
import com.viralgaraj.lms.dto.EmployeeDtos.EmployeeResponse;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

@Slf4j
@Service
@RequiredArgsConstructor
public class EmployeeService {

    private static final Pattern EMAIL_RE = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final Set<String> REQUIRED_HEADERS = Set.of("fullname", "email", "department");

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
        List<Course> courses = Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc());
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
        return toResponse(user, Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()), LocalDate.now());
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
        return toResponse(saved, Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()), LocalDate.now());
    }

    /**
     * Bulk-onboard employees from a CSV ({@code fullName,email,department,joinedAt}
     * — joinedAt is optional and defaults to today). Every row is validated
     * before anything is persisted, so one bad row can't roll back the rest:
     * this is a batch report, not an all-or-nothing transaction.
     */
    @Transactional
    public BulkImportResponse bulkImport(MultipartFile file, UUID companyIdParam) {
        UUID companyId = SecurityUtils.isAdmin() ? companyIdParam : SecurityUtils.currentPrincipal().companyId();
        if (companyId == null) {
            throw new BadRequestException("A company is required to import employees.");
        }
        Company company = companyService.requireById(companyId);

        List<CSVRecord> records;
        try (CSVParser parser = CSVFormat.DEFAULT.builder()
                .setHeader().setSkipHeaderRecord(true).setIgnoreSurroundingSpaces(true).setTrim(true)
                .setIgnoreHeaderCase(true)
                .build()
                .parse(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            if (!parser.getHeaderNames().stream().map(h -> h.toLowerCase().trim()).collect(java.util.stream.Collectors.toSet())
                    .containsAll(REQUIRED_HEADERS)) {
                throw new BadRequestException("CSV must have fullName, email, and department columns (joinedAt is optional).");
            }
            records = parser.getRecords();
        } catch (IOException e) {
            throw new BadRequestException("Could not read the uploaded file.");
        }

        List<BulkImportRowResult> results = new ArrayList<>();
        List<User> toCreate = new ArrayList<>();
        Set<String> seenInBatch = new HashSet<>();

        for (CSVRecord record : records) {
            int row = (int) record.getRecordNumber() + 1; // +1 so the header counts as row 1
            String fullName = trimToNull(record, "fullName");
            String rawEmail = trimToNull(record, "email");
            String department = trimToNull(record, "department");
            String joinedAtRaw = trimToNull(record, "joinedAt");

            String email = rawEmail == null ? null : rawEmail.toLowerCase();
            String reason = null;
            if (fullName == null) {
                reason = "Missing full name";
            } else if (email == null || !EMAIL_RE.matcher(email).matches()) {
                reason = "Missing or invalid email";
            } else if (department == null) {
                reason = "Missing department";
            } else if (!seenInBatch.add(email)) {
                reason = "Duplicate email within this file";
            } else if (userRepository.existsByEmailIgnoreCase(email)) {
                reason = "An account with this email already exists";
            }

            LocalDate joinedAt = LocalDate.now();
            if (reason == null && joinedAtRaw != null) {
                try {
                    joinedAt = LocalDate.parse(joinedAtRaw);
                } catch (DateTimeParseException e) {
                    reason = "Invalid joinedAt (use YYYY-MM-DD): " + joinedAtRaw;
                }
            }

            if (reason != null) {
                results.add(new BulkImportRowResult(row, rawEmail, false, reason));
                continue;
            }

            Department dept = departmentRepository.findByCompanyAndNameIgnoreCase(company, department)
                    .orElseGet(() -> departmentRepository.save(
                            Department.builder().company(company).name(department).build()));
            toCreate.add(User.builder()
                    .company(company)
                    .email(email)
                    .fullName(fullName)
                    .role(Role.EMPLOYEE)
                    .status(UserStatus.PENDING)
                    .department(dept)
                    .joinedAt(joinedAt)
                    .build());
            results.add(new BulkImportRowResult(row, email, true, null));
        }

        List<User> saved = userRepository.saveAll(toCreate);
        for (User user : saved) {
            scheduleRepository.save(EmployeeSchedule.builder()
                    .user(user)
                    .programStartDate(user.getJoinedAt())
                    .build());
            try {
                authService.sendInvite(user);
            } catch (Exception e) {
                // The account is created either way; don't fail the batch over a mail hiccup.
                log.warn("Failed to send invite to {} during bulk import: {}", user.getEmail(), e.getMessage());
            }
        }

        long created = results.stream().filter(BulkImportRowResult::created).count();
        return new BulkImportResponse((int) created, results.size() - (int) created, results);
    }

    private static String trimToNull(CSVRecord record, String header) {
        if (!record.isMapped(header)) {
            return null;
        }
        String value = record.get(header);
        if (value == null) {
            return null;
        }
        value = value.trim();
        return value.isEmpty() ? null : value;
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
                completedByCourseSlug,
                user.getStatus().name(),
                user.getLastLoginAt(),
                user.isAwaitingApproval(),
                user.getCreatedAt());
    }

    /**
     * Set an employee's account status. HR may only act on employees in their
     * own company; ADMIN may act on any. Mirrors {@link UserService#update}'s
     * status rule: a PENDING account can't be force-activated — it becomes
     * ACTIVE on its own once the employee sets a password.
     */
    @Transactional
    public EmployeeResponse setStatus(UUID id, String statusValue) {
        User user = requireEmployee(id);
        if (user.isAwaitingApproval()) {
            throw new BadRequestException("This is a pending access request. Approve or reject it first.");
        }
        UserStatus next = parseStatus(statusValue);
        if (next == UserStatus.ACTIVE && user.getStatus() == UserStatus.PENDING) {
            throw new BadRequestException("This employee hasn't set a password yet — they become active automatically once they do.");
        }
        user.setStatus(next);
        return toResponse(user, Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()), LocalDate.now());
    }

    /** Re-sends the set-password invitation to an employee who never accepted the first one. */
    @Transactional
    public void resendInvite(UUID id) {
        User user = requireEmployee(id);
        if (user.isAwaitingApproval()) {
            throw new BadRequestException("This is a pending access request. Approve it to send the invitation.");
        }
        if (user.getStatus() != UserStatus.PENDING || user.getPasswordHash() != null) {
            throw new BadRequestException("Only invited employees who haven't set a password can be re-invited.");
        }
        authService.sendInvite(user);
    }

    /** Permanently removes an employee (and, via cascade, their progress and quiz attempts). */
    @Transactional
    public void remove(UUID id) {
        userRepository.delete(requireEmployee(id));
    }

    /** Loads a user by id, guarding that it is actually an EMPLOYEE in the caller's company (or ADMIN). */
    private User requireEmployee(UUID id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Employee", id));
        if (user.getRole() != Role.EMPLOYEE) {
            throw ResourceNotFoundException.of("Employee", id);
        }
        SecurityUtils.assertSameCompanyOrAdmin(user.getCompany() != null ? user.getCompany().getId() : null);
        return user;
    }

    private UserStatus parseStatus(String status) {
        try {
            return UserStatus.valueOf(status);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid status: " + status + " (expected ACTIVE | INACTIVE)");
        }
    }
}
