package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.EmployeeDtos;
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
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import java.util.Locale;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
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
    private final SessionService sessionService;
    private final DepartmentProvisioner departmentProvisioner;
    private final AuditService auditService;
    private final SeatService seatService;
    private final com.viralgaraj.lms.service.privacy.PersonalDataEraser personalDataEraser;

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
        // One prefetch for the whole roster: a few queries instead of several per employee.
        ProgressCalculationService.Batch batch = progressCalculationService.prefetch(employees);
        return employees.stream().map(u -> toResponse(u, courses, today, batch)).toList();
    }

    static final int MAX_PAGE_SIZE = 100;

    /** Roster tabs: ALL and the status tabs leave out access requests, which have their own tab. */
    public enum EmployeeTab { ALL, ACTIVE, PENDING, INACTIVE, REQUESTS }

    public enum EmployeeSort { OVERDUE, PROGRESS, NAME, JOINED }

    public record EmployeePageQuery(String q, EmployeeTab tab, String department, UUID companyId, EmployeeSort sort) {
    }

    /**
     * One page of the caller's roster. Search, tab and department filter in the database. Name and
     * joined-date sorts page in the database too; the overdue and progress sorts are computed, so
     * the filtered set is summarised (one prefetch) and only the requested page is returned.
     */
    @Transactional(readOnly = true)
    public EmployeeDtos.EmployeePage page(EmployeePageQuery query, int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        int safePage = Math.max(page, 0);
        UUID scope = SecurityUtils.resolveCompanyScope(query.companyId());
        EmployeeTab tab = query.tab() == null ? EmployeeTab.ALL : query.tab();
        EmployeeSort sort = query.sort() == null ? EmployeeSort.OVERDUE : query.sort();
        Specification<User> spec = employeeFilters(query, scope, tab);
        List<Course> courses = Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc());
        LocalDate today = LocalDate.now();
        Map<UUID, ProgressCalculationService.EmployeeSummaryView> summarised = new HashMap<>();

        List<User> pageUsers;
        long total;
        ProgressCalculationService.Batch batch;
        if (sort == EmployeeSort.NAME || sort == EmployeeSort.JOINED) {
            Sort order = (sort == EmployeeSort.NAME
                    ? Sort.by(Sort.Order.asc("fullName").ignoreCase())
                    : Sort.by(Sort.Order.desc("joinedAt").nullsLast(), Sort.Order.asc("fullName").ignoreCase()))
                    .and(Sort.by("id"));
            Page<User> result = userRepository.findAll(spec, PageRequest.of(safePage, safeSize, order));
            pageUsers = result.getContent();
            total = result.getTotalElements();
            batch = progressCalculationService.prefetch(pageUsers);
        } else {
            List<User> all = userRepository.findAll(spec, Sort.by(Sort.Order.asc("fullName").ignoreCase()).and(Sort.by("id")));
            batch = progressCalculationService.prefetch(all);
            for (User u : all) {
                summarised.put(u.getId(), progressCalculationService.summarize(u, courses, today, batch));
            }
            java.util.Comparator<User> metric = sort == EmployeeSort.OVERDUE
                    ? java.util.Comparator.comparingInt(u -> -summarised.get(u.getId()).totalOverdue())
                    : java.util.Comparator.comparingInt(u -> -summarised.get(u.getId()).overallPercent());
            List<User> sorted = new ArrayList<>(all);
            sorted.sort(metric); // stable: ties keep the A–Z order
            total = sorted.size();
            int from = (int) Math.min((long) safePage * safeSize, total);
            pageUsers = sorted.subList(from, (int) Math.min(from + (long) safeSize, total));
        }
        ProgressCalculationService.Batch pageBatch = batch;
        List<EmployeeResponse> items = pageUsers.stream().map(u -> toResponse(u, courses, today, pageBatch)).toList();

        Map<String, Long> counts = new LinkedHashMap<>();
        for (EmployeeTab t : EmployeeTab.values()) {
            counts.put(t.name(), 0L);
        }
        for (Object[] row : scope == null ? userRepository.countEmployeesByStatusAndApproval()
                : userRepository.countEmployeesByStatusAndApproval(scope)) {
            UserStatus status = (UserStatus) row[0];
            boolean request = (Boolean) row[1];
            long n = (Long) row[2];
            if (request) {
                counts.merge(EmployeeTab.REQUESTS.name(), n, Long::sum);
            } else {
                counts.merge(EmployeeTab.ALL.name(), n, Long::sum);
                counts.merge(status.name(), n, Long::sum);
            }
        }
        List<String> departments = scope == null ? userRepository.employeeDepartmentNames()
                : userRepository.employeeDepartmentNames(scope);
        return new EmployeeDtos.EmployeePage(items, safePage, safeSize, total, counts,
                atRisk(scope, courses, today, summarised), departments);
    }

    /** Active roster employees with overdue lessons, like the dashboard and analytics; reuses summaries already made. */
    private long atRisk(UUID scope, List<Course> courses, LocalDate today,
                        Map<UUID, ProgressCalculationService.EmployeeSummaryView> known) {
        List<User> active = (scope == null
                ? userRepository.findByRoleAndStatus(Role.EMPLOYEE, UserStatus.ACTIVE)
                : userRepository.findByCompany_IdAndRoleAndStatus(scope, Role.EMPLOYEE, UserStatus.ACTIVE))
                .stream().filter(u -> !u.isAwaitingApproval()).toList();
        List<User> missing = active.stream().filter(u -> !known.containsKey(u.getId())).toList();
        if (!missing.isEmpty()) {
            ProgressCalculationService.Batch batch = progressCalculationService.prefetch(missing);
            for (User u : missing) {
                known.put(u.getId(), progressCalculationService.summarize(u, courses, today, batch));
            }
        }
        return active.stream().filter(u -> "at-risk".equals(known.get(u.getId()).status())).count();
    }

    private static Specification<User> employeeFilters(EmployeePageQuery f, UUID scope, EmployeeTab tab) {
        return (root, q, cb) -> {
            List<Predicate> where = new ArrayList<>();
            where.add(cb.equal(root.get("role"), Role.EMPLOYEE));
            if (scope != null) {
                where.add(cb.equal(root.get("company").get("id"), scope));
            }
            switch (tab) {
                case REQUESTS -> where.add(cb.isTrue(root.get("awaitingApproval")));
                case ALL -> where.add(cb.isFalse(root.get("awaitingApproval")));
                case ACTIVE, PENDING, INACTIVE -> {
                    where.add(cb.isFalse(root.get("awaitingApproval")));
                    where.add(cb.equal(root.get("status"), UserStatus.valueOf(tab.name())));
                }
            }
            Join<User, Department> dept = null;
            if (f.department() != null && !f.department().isBlank()) {
                dept = root.join("department", JoinType.LEFT);
                where.add(cb.equal(dept.get("name"), f.department()));
            }
            if (f.q() != null && !f.q().isBlank()) {
                String like = "%" + f.q().trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\")
                        .replace("%", "\\%").replace("_", "\\_") + "%";
                if (dept == null) {
                    dept = root.join("department", JoinType.LEFT);
                }
                where.add(cb.or(
                        cb.like(cb.lower(root.get("fullName")), like, '\\'),
                        cb.like(cb.lower(root.get("email")), like, '\\'),
                        cb.like(cb.lower(dept.get("name")), like, '\\')));
            }
            return cb.and(where.toArray(Predicate[]::new));
        };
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
        seatService.reserve(company.getId(), 1, "add an employee");
        // The form offers the company's departments; new ones are added on the Departments page.
        Department department = departmentRepository
                .findByCompanyAndNameIgnoreCase(company, req.department().trim())
                .orElseThrow(() -> new BadRequestException("\"" + req.department().trim() + "\" isn't a department of "
                        + company.getName() + ". Pick one from the list, or ask an admin to add it."));
        String dateProblem = StartDates.problem(req.joinedAt(), LocalDate.now());
        if (dateProblem != null) {
            throw new BadRequestException("The joined date " + dateProblem + ".");
        }
        LocalDate programStart = LocalDate.now();
        if (req.programStartDate() != null) {
            requireHr("set a program start date");
            String startProblem = StartDates.problem(req.programStartDate(), LocalDate.now());
            if (startProblem != null) {
                throw new BadRequestException("The program start date " + startProblem + ".");
            }
            programStart = req.programStartDate();
        }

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
        // The first series opens on the program start date HR chose, else today: never the
        // join date, which can be years back and would make every lesson overdue at once.
        scheduleRepository.save(EmployeeSchedule.builder()
                .user(saved)
                .programStartDate(programStart)
                .build());
        // New hire is PENDING with no password — email an invite to set one.
        authService.sendInvite(saved);
        auditService.record(AuditAction.EMPLOYEE_CREATED, AuditService.Target.employee(saved),
                "Added " + saved.getFullName() + " to " + department.getName() + " and sent them an invitation",
                AuditService.Details.create()
                        .change("Name", null, saved.getFullName())
                        .change("Email", null, saved.getEmail())
                        .change("Department", null, department.getName())
                        .change("Start date", null, saved.getJoinedAt()));
        return toResponse(saved, Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()), LocalDate.now());
    }

    /**
     * Bulk-onboard employees from a CSV ({@code fullName,email,department,joinedAt,programStartDate}
     * — the dates are optional and default to today; only HR may send programStartDate).
     * Every row is validated
     * before anything is persisted, so one bad row can't roll back the rest:
     * this is a batch report, not an all-or-nothing transaction.
     *
     * <p>Spreadsheet exports are accepted as they come: common header names
     * ("Name", "Email address", "Joined", "Start date"…), Excel's UTF-8 BOM, and
     * the usual date styles (see {@link ImportDates}).
     */
    @Transactional
    public BulkImportResponse bulkImport(MultipartFile file, UUID companyIdParam) {
        UUID companyId = SecurityUtils.isAdmin() ? companyIdParam : SecurityUtils.currentPrincipal().companyId();
        if (companyId == null) {
            throw new BadRequestException("A company is required to import employees.");
        }
        Company company = companyService.requireById(companyId);

        List<CSVRecord> records;
        Map<String, Integer> columns;
        try (CSVParser parser = CSVFormat.DEFAULT.builder()
                .setIgnoreSurroundingSpaces(true).setTrim(true).setIgnoreEmptyLines(true)
                .build()
                .parse(new InputStreamReader(new BOMStripper(file.getInputStream()), StandardCharsets.UTF_8))) {
            records = new ArrayList<>(parser.getRecords());
        } catch (IOException | java.io.UncheckedIOException e) {
            throw new BadRequestException("Could not read the uploaded file.");
        }
        if (records.isEmpty()) {
            throw new BadRequestException("The file is empty.");
        }
        columns = mapColumns(records.remove(0));
        if (!columns.keySet().containsAll(REQUIRED_HEADERS)) {
            throw new BadRequestException("CSV must have fullName, email, and department columns (joinedAt is optional).");
        }
        if (columns.containsKey("programstartdate")) {
            requireHr("set program start dates; remove the programStartDate column and the employees start today");
        }

        // Day/month order is decided once for the whole file, from its unambiguous dates.
        ImportDates.Order dateOrder = ImportDates.detectOrder(records.stream()
                .flatMap(r -> java.util.stream.Stream.of(cell(r, columns, "joinedat"), cell(r, columns, "programstartdate")))
                .toList());

        List<BulkImportRowResult> results = new ArrayList<>();
        List<User> toCreate = new ArrayList<>();
        Map<User, LocalDate> programStarts = new HashMap<>();
        Set<String> seenInBatch = new HashSet<>();
        Map<String, Department> departments = new HashMap<>();

        for (CSVRecord record : records) {
            int row = (int) record.getRecordNumber(); // the header is row 1
            String fullName = cell(record, columns, "fullname");
            String rawEmail = cell(record, columns, "email");
            String department = cell(record, columns, "department");
            String joinedAtRaw = cell(record, columns, "joinedat");
            String programStartRaw = cell(record, columns, "programstartdate");
            if (fullName == null && rawEmail == null && department == null && joinedAtRaw == null && programStartRaw == null) {
                continue; // a blank spreadsheet row
            }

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
                ImportDates.Result parsed = ImportDates.parse(joinedAtRaw, dateOrder);
                String dateProblem = parsed.error() == null ? StartDates.problem(parsed.date(), LocalDate.now()) : null;
                if (parsed.error() != null) {
                    reason = "Joined date: " + parsed.error();
                } else if (dateProblem != null) {
                    reason = "Joined date " + dateProblem;
                } else {
                    joinedAt = parsed.date();
                }
            }
            LocalDate programStart = LocalDate.now();
            if (reason == null && programStartRaw != null) {
                ImportDates.Result parsed = ImportDates.parse(programStartRaw, dateOrder);
                String dateProblem = parsed.error() == null ? StartDates.problem(parsed.date(), LocalDate.now()) : null;
                if (parsed.error() != null) {
                    reason = "Program start date: " + parsed.error();
                } else if (dateProblem != null) {
                    reason = "Program start date " + dateProblem;
                } else {
                    programStart = parsed.date();
                }
            }

            if (reason != null) {
                results.add(new BulkImportRowResult(row, rawEmail, false, reason));
                continue;
            }

            Department dept = departments.computeIfAbsent(department.toLowerCase(java.util.Locale.ROOT), k ->
                    departmentRepository.findByCompanyAndNameIgnoreCase(company, department)
                            // New names link to the department catalogue when they match a standard one.
                            .orElseGet(() -> departmentProvisioner.addByName(company, department)));
            User hire = User.builder()
                    .company(company)
                    .email(email)
                    .fullName(fullName)
                    .role(Role.EMPLOYEE)
                    .status(UserStatus.PENDING)
                    .department(dept)
                    .joinedAt(joinedAt)
                    .build();
            toCreate.add(hire);
            programStarts.put(hire, programStart);
            results.add(new BulkImportRowResult(row, email, true, null));
        }

        // All or nothing: a file that needs more seats than are left imports no one.
        seatService.reserve(company.getId(), toCreate.size(),
                "import " + (toCreate.size() == 1 ? "this employee" : "these " + toCreate.size() + " employees"));
        List<User> saved = userRepository.saveAll(toCreate);
        for (int i = 0; i < saved.size(); i++) {
            User user = saved.get(i);
            scheduleRepository.save(EmployeeSchedule.builder()
                    .user(user)
                    .programStartDate(programStarts.get(toCreate.get(i)))
                    .build());
            try {
                authService.sendInvite(user);
            } catch (Exception e) {
                // The account is created either way; don't fail the batch over a mail hiccup.
                log.warn("Failed to send invite to {} during bulk import: {}", user.getEmail(), e.getMessage());
            }
        }

        long created = results.stream().filter(BulkImportRowResult::created).count();
        if (created > 0) {
            int skipped = results.size() - (int) created;
            String fileName = file.getOriginalFilename() == null || file.getOriginalFilename().isBlank()
                    ? "a CSV file" : file.getOriginalFilename();
            AuditService.Details details = AuditService.Details.create();
            saved.forEach(u -> details.item(u.getFullName() + " (" + u.getEmail() + ") · "
                    + (u.getDepartment() != null ? u.getDepartment().getName() : "No department")));
            auditService.record(AuditAction.EMPLOYEES_IMPORTED,
                    new AuditService.Target("COMPANY", company.getId(), company.getName()),
                    "Imported " + created + " employee" + (created == 1 ? "" : "s") + " from " + fileName
                            + (skipped > 0 ? " (" + skipped + " row" + (skipped == 1 ? "" : "s") + " skipped)" : ""),
                    details);
        }
        return new BulkImportResponse((int) created, results.size() - (int) created, results);
    }

    /** Header aliases (compared lower-case, letters and digits only). */
    private static final Map<String, String> HEADER_ALIASES = Map.ofEntries(
            Map.entry("fullname", "fullname"), Map.entry("name", "fullname"), Map.entry("employeename", "fullname"),
            Map.entry("employee", "fullname"), Map.entry("fullnames", "fullname"),
            Map.entry("email", "email"), Map.entry("emailaddress", "email"), Map.entry("workemail", "email"),
            Map.entry("mail", "email"), Map.entry("emailid", "email"),
            Map.entry("department", "department"), Map.entry("dept", "department"), Map.entry("team", "department"),
            Map.entry("joinedat", "joinedat"), Map.entry("joined", "joinedat"), Map.entry("joindate", "joinedat"),
            Map.entry("joiningdate", "joinedat"), Map.entry("datejoined", "joinedat"),
            Map.entry("dateofjoining", "joinedat"), Map.entry("startdate", "joinedat"), Map.entry("hiredate", "joinedat"),
            Map.entry("joinedon", "joinedat"),
            Map.entry("programstartdate", "programstartdate"), Map.entry("programstart", "programstartdate"),
            Map.entry("programstartson", "programstartdate"), Map.entry("learningstartdate", "programstartdate"));

    private static Map<String, Integer> mapColumns(CSVRecord header) {
        Map<String, Integer> out = new HashMap<>();
        for (int i = 0; i < header.size(); i++) {
            String key = header.get(i).toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]", "");
            String canonical = HEADER_ALIASES.get(key);
            if (canonical != null) {
                out.putIfAbsent(canonical, i);
            }
        }
        return out;
    }

    private static String cell(CSVRecord record, Map<String, Integer> columns, String column) {
        Integer i = columns.get(column);
        if (i == null || i >= record.size()) {
            return null;
        }
        String value = record.get(i);
        if (value == null) {
            return null;
        }
        value = value.strip();
        return value.isEmpty() ? null : value;
    }

    /** Drops the UTF-8 byte-order mark Excel writes at the start of "CSV UTF-8" files. */
    private static final class BOMStripper extends java.io.PushbackInputStream {
        BOMStripper(java.io.InputStream in) throws IOException {
            super(in, 3);
            byte[] head = new byte[3];
            int n = readNBytes(head, 0, 3);
            boolean bom = n == 3 && (head[0] & 0xFF) == 0xEF && (head[1] & 0xFF) == 0xBB && (head[2] & 0xFF) == 0xBF;
            if (!bom && n > 0) {
                unread(head, 0, n);
            }
        }
    }

    private EmployeeResponse toResponse(User user, List<Course> courses, LocalDate today) {
        return toResponse(user, courses, today, progressCalculationService.prefetch(List.of(user)));
    }

    private EmployeeResponse toResponse(User user, List<Course> courses, LocalDate today, ProgressCalculationService.Batch batch) {
        ProgressCalculationService.EmployeeSummaryView summary =
                progressCalculationService.summarize(user, courses, today, batch);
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
                batch.programStart(user),
                batch.openSeriesStarts(user),
                completedByCourseSlug,
                new EmployeeDtos.ProgressSummary(summary.overallPercent(), summary.totalOverdue(), summary.status()),
                user.getStatus().name(),
                user.getLastLoginAt(),
                user.isAwaitingApproval(),
                user.getCreatedAt(),
                user.getAvatarUrl());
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
        // A deactivated employee still holds their seat, so re-activating needs no new one.
        UserStatus before = user.getStatus();
        user.setStatus(next);
        if (before != next) {
            auditService.record(AuditAction.EMPLOYEE_STATUS_CHANGED, AuditService.Target.employee(user),
                    (next == UserStatus.ACTIVE ? "Re-activated " : "Deactivated ") + user.getFullName(),
                    AuditService.Details.create().change("Status", statusLabel(before), statusLabel(next)));
        }
        if (next != UserStatus.ACTIVE) {
            sessionService.revokeAllForUser(user, SessionRevokeReason.ACCOUNT_CHANGED,
                    SecurityUtils.currentPrincipal().userId(), null);
        }
        return toResponse(user, Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()), LocalDate.now());
    }

    /**
     * HR/Admin: rename an employee or move them to another department of their own
     * company. Only HR may change the joined date. HR may only edit employees of their
     * own company (see requireEmployee).
     */
    @Transactional
    public EmployeeResponse update(UUID id, EmployeeDtos.UpdateEmployeeRequest req) {
        User user = requireEmployee(id);
        if (user.isAwaitingApproval()) {
            throw new BadRequestException("This is a pending access request. Approve or reject it first.");
        }
        String nameBefore = user.getFullName();
        String departmentBefore = user.getDepartment() != null ? user.getDepartment().getName() : null;
        LocalDate joinedBefore = user.getJoinedAt();
        if (req.joinedAt() != null && !req.joinedAt().equals(joinedBefore)) {
            requireHr("change the joined date");
            String dateProblem = StartDates.problem(req.joinedAt(), LocalDate.now());
            if (dateProblem != null) {
                throw new BadRequestException("The joined date " + dateProblem + ".");
            }
            user.setJoinedAt(req.joinedAt());
        }
        if (req.fullName() != null) {
            String name = req.fullName().strip();
            if (name.length() < 2 || name.length() > 100) {
                throw new BadRequestException("Name must be 2 to 100 characters.");
            }
            user.setFullName(name);
        }
        if (req.department() != null) {
            Company company = user.getCompany();
            String wanted = req.department().strip();
            Department department = departmentRepository.findByCompanyAndNameIgnoreCase(company, wanted)
                    .orElseThrow(() -> new BadRequestException("\"" + wanted + "\" isn't a department of "
                            + company.getName() + ". Pick one from the list, or ask an admin to add it."));
            user.setDepartment(department);
        }
        AuditService.Details changes = AuditService.Details.create()
                .change("Name", nameBefore, user.getFullName())
                .change("Department", departmentBefore, user.getDepartment() != null ? user.getDepartment().getName() : null)
                .change("Joined date", joinedBefore, user.getJoinedAt());
        if (!changes.isEmpty()) {
            auditService.record(AuditAction.EMPLOYEE_UPDATED, AuditService.Target.employee(user),
                    "Edited " + user.getFullName() + "'s " + changes.changes().stream()
                            .map(c -> c.field().toLowerCase()).collect(java.util.stream.Collectors.joining(" and ")),
                    changes);
        }
        return toResponse(user, Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()), LocalDate.now());
    }

    /** Employee records (joined and program start dates) belong to HR: an admin can see them but not set them. */
    private static void requireHr(String action) {
        if (SecurityUtils.currentPrincipal().role() != Role.HR) {
            throw new org.springframework.security.access.AccessDeniedException("Only HR can " + action + ".");
        }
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
        auditService.record(AuditAction.EMPLOYEE_INVITE_RESENT, AuditService.Target.employee(user),
                "Re-sent the invitation email to " + user.getFullName(), null);
    }

    /** Permanently removes an employee: their progress and quiz attempts (cascade) and every copy of their details. */
    @Transactional
    public void remove(UUID id) {
        User user = requireEmployee(id);
        auditService.record(AuditAction.EMPLOYEE_DELETED, AuditService.Target.employee(user),
                "Deleted " + user.getFullName() + " and all their progress",
                AuditService.Details.create()
                        .change("Email", user.getEmail(), null)
                        .change("Department", user.getDepartment() != null ? user.getDepartment().getName() : null, null));
        personalDataEraser.eraseTraces(user);
        userRepository.delete(user);
    }

    private static String statusLabel(UserStatus status) {
        return switch (status) {
            case ACTIVE -> "Active";
            case INACTIVE -> "Inactive";
            case PENDING -> "Invited";
        };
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
