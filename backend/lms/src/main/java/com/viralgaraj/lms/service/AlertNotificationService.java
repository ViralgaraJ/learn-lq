package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.AlertDtos.AlertGroup;
import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
import com.viralgaraj.lms.dto.AlertDtos.AlertSummary;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Derives deadline alerts for lessons that are overdue or about to be overdue,
 * from each employee's personal drip schedule (the same one that governs their
 * video unlocks). Delivered on read: an EMPLOYEE gets their own alerts; an HR
 * gets every employee in their company; ADMIN gets all (optionally one company).
 */
@Service
@RequiredArgsConstructor
public class AlertNotificationService {

    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final ProgressCalculationService progressCalculationService;

    /** How many days before its deadline a lesson counts as "about to be overdue". */
    @Value("${app.notifications.due-soon-days:3}")
    private int dueSoonDays;

    /**
     * How long an HR / admin alert list is reused before it is worked out again (0 = never reused).
     * Progress made in the meantime shows up in their view at most this late.
     */
    @Value("${app.notifications.org-alert-cache-seconds:300}")
    private int orgCacheSeconds;

    private final Map<String, CachedAlerts> orgCache = new ConcurrentHashMap<>();

    /** Most alerts an HR / admin view gets at once; an employee always gets all of their own. */
    static final int DEFAULT_ORG_LIMIT = 500;
    static final int MAX_LIMIT = 2_000;
    /** Groups (departments or companies) named in a summary. */
    static final int TOP_GROUPS = 5;

    /**
     * The caller's alerts, most urgent first, capped at {@code limit} (for HR and admins
     * {@link #DEFAULT_ORG_LIMIT} when none is given), with totals across all of them.
     */
    @Transactional(readOnly = true)
    public com.viralgaraj.lms.dto.AlertDtos.AlertPage alertPage(UUID companyId, Integer limit) {
        List<AlertResponse> all = alertsForCurrentUser(companyId);
        boolean employee = SecurityUtils.currentPrincipal().role() == Role.EMPLOYEE;
        int cap = limit != null ? Math.max(1, Math.min(limit, MAX_LIMIT)) : (employee ? Integer.MAX_VALUE : DEFAULT_ORG_LIMIT);
        int overdueAlerts = (int) all.stream().filter(a -> "overdue".equals(a.type())).count();
        int overdueLessons = all.stream().mapToInt(AlertResponse::overdueInSeries).sum();
        return new com.viralgaraj.lms.dto.AlertDtos.AlertPage(
                all.size() > cap ? List.copyOf(all.subList(0, cap)) : all, all.size(), overdueLessons, all.size() - overdueAlerts);
    }

    @Transactional(readOnly = true)
    public List<AlertResponse> alertsForCurrentUser(UUID companyId) {
        AuthPrincipal principal = SecurityUtils.currentPrincipal();
        List<Course> courses = Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc());
        LocalDate today = LocalDate.now();
        List<AlertResponse> out = new ArrayList<>();

        if (principal.role() == Role.EMPLOYEE) {
            User me = userRepository.findById(principal.userId())
                    .orElseThrow(() -> ResourceNotFoundException.of("User", principal.userId()));
            out.addAll(employeeAlerts(me, courses, today, false, dueSoonDays, progressCalculationService.prefetch(List.of(me))));
        } else {
            // HR is confined to its own company; ADMIN sees all (or one company).
            return orgAlerts(SecurityUtils.resolveCompanyScope(companyId), courses, today)
                    .stream().map(OrgAlert::alert).toList();
        }

        // Most urgent first: overdue (negative days) ascending, then soonest due.
        out.sort(Comparator.comparingInt(AlertResponse::daysUntilDeadline));
        return out;
    }

    /**
     * Totals for HR (grouped by department) or an admin (grouped by company, unless narrowed
     * to one), for the notification bell: a large organisation gets a couple of summary
     * notifications a day instead of one per employee and lesson.
     */
    @Transactional(readOnly = true)
    public AlertSummary summary(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        LocalDate today = LocalDate.now();
        List<OrgAlert> alerts = orgAlerts(scope, Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()), today);
        boolean byCompany = scope == null;

        Set<String> overdueEmployees = new HashSet<>();
        Set<String> dueSoonEmployees = new HashSet<>();
        int overdue = 0;
        int newlyOverdue = 0;
        int dueSoon = 0;
        Map<String, GroupTally> groups = new LinkedHashMap<>();
        for (OrgAlert a : alerts) {
            String employee = a.alert().employeeId();
            if ("overdue".equals(a.alert().type())) {
                overdue += a.alert().overdueInSeries();
                overdueEmployees.add(employee);
                if (a.alert().daysUntilDeadline() == -1) {
                    newlyOverdue++;
                }
                String id = byCompany ? a.companyId() : a.departmentId();
                String name = byCompany ? a.companyName() : a.departmentName();
                GroupTally g = groups.computeIfAbsent(id == null ? "none" : id,
                        k -> new GroupTally(k, name == null ? (byCompany ? "No company" : "No department") : name));
                g.lessons += a.alert().overdueInSeries();
                g.employees.add(employee);
            } else {
                dueSoon++;
                dueSoonEmployees.add(employee);
            }
        }
        List<AlertGroup> top = groups.values().stream()
                .sorted(Comparator.comparingInt((GroupTally g) -> g.employees.size()).reversed()
                        .thenComparing(Comparator.comparingInt((GroupTally g) -> g.lessons).reversed())
                        .thenComparing(g -> g.name))
                .limit(TOP_GROUPS)
                .map(g -> new AlertGroup(g.id, g.name, g.lessons, g.employees.size()))
                .toList();
        return new AlertSummary(today, overdue, overdueEmployees.size(), newlyOverdue,
                dueSoon, dueSoonEmployees.size(), dueSoonDays, byCompany ? "company" : "department", top);
    }

    /**
     * Every active employee's alerts in a company (or all companies when {@code scope} is null),
     * most urgent first. Kept for {@link #orgCacheSeconds} so a large organisation's bell,
     * polled every couple of minutes by each HR / admin, doesn't recompute 20,000 schedules each time.
     */
    private List<OrgAlert> orgAlerts(UUID scope, List<Course> courses, LocalDate today) {
        String key = scope == null ? "all" : scope.toString();
        CachedAlerts cached = orgCache.get(key);
        if (orgCacheSeconds > 0 && cached != null && cached.day().equals(today) && System.nanoTime() < cached.expiresAt()) {
            return cached.alerts();
        }
        // Active accounts only, like the deadline emails: invited employees can't sign in
        // yet and deactivated ones can't learn, so their lessons aren't something to chase.
        List<User> employees = (scope == null
                ? userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)
                : userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(scope, Role.EMPLOYEE))
                .stream().filter(u -> u.getStatus() == UserStatus.ACTIVE).toList();
        // Everyone's schedule and progress in a few queries, not several per employee.
        ProgressCalculationService.Batch batch = progressCalculationService.prefetch(employees);
        List<OrgAlert> out = new ArrayList<>();
        for (User e : employees) {
            // Names are read now, inside the transaction, so the cached copy never touches lazy proxies.
            String companyIdOf = e.getCompany() != null ? e.getCompany().getId().toString() : null;
            String companyName = e.getCompany() != null ? e.getCompany().getName() : null;
            String departmentId = e.getDepartment() != null ? e.getDepartment().getId().toString() : null;
            String departmentName = e.getDepartment() != null ? e.getDepartment().getName() : null;
            for (AlertResponse a : employeeAlerts(e, courses, today, true, dueSoonDays, batch)) {
                out.add(new OrgAlert(a, companyIdOf, companyName, departmentId, departmentName));
            }
        }
        out.sort(Comparator.comparingInt(a -> a.alert().daysUntilDeadline()));
        List<OrgAlert> result = List.copyOf(out);
        if (orgCacheSeconds > 0) {
            orgCache.put(key, new CachedAlerts(today, System.nanoTime() + orgCacheSeconds * 1_000_000_000L, result));
        }
        return result;
    }

    private record OrgAlert(AlertResponse alert, String companyId, String companyName,
                            String departmentId, String departmentName) {
    }

    private record CachedAlerts(LocalDate day, long expiresAt, List<OrgAlert> alerts) {
    }

    private static final class GroupTally {
        final String id;
        final String name;
        int lessons;
        final Set<String> employees = new HashSet<>();

        GroupTally(String id, String name) {
            this.id = id;
            this.name = name;
        }
    }

    /**
     * One employee's overdue / due-soon alerts as of {@code today}, without needing
     * a logged-in caller — used by the daily deadline-email job, which applies each
     * company's own "days before" window instead of the global default.
     */
    @Transactional(readOnly = true)
    public List<AlertResponse> alertsForEmployee(User employee, List<Course> courses, LocalDate today, int dueSoonWindowDays) {
        return employeeAlerts(employee, courses, today, false, dueSoonWindowDays, progressCalculationService.prefetch(List.of(employee)));
    }

    private List<AlertResponse> employeeAlerts(User employee, List<Course> courses, LocalDate today,
                                               boolean includeName, int dueSoonWindowDays,
                                               ProgressCalculationService.Batch batch) {
        Set<UUID> completed = batch.completedSections(employee);

        UUID companyId = employee.getCompany() != null ? employee.getCompany().getId() : null;
        List<AlertResponse> out = new ArrayList<>();
        for (Course course : courses) {
            List<Section> sections = batch.curriculum(course, companyId);
            // The lesson the employee is (or should be) working on: the first
            // incomplete one. Sequential gating means later lessons aren't
            // actionable yet, so this is the only deadline that applies.
            int idx = -1;
            for (int i = 0; i < sections.size(); i++) {
                if (!completed.contains(sections.get(i).getId())) {
                    idx = i;
                    break;
                }
            }
            if (idx < 0) {
                continue; // course fully complete
            }
            Section sec = sections.get(idx);
            LocalDate effStart = batch.seriesStart(employee, course);
            if (effStart == null) {
                continue; // the series before it isn't finished: nothing due here yet
            }
            SectionStatus status = DripCalculator.status(effStart, idx,
                    course.getVideosPerRelease(), course.getReleaseIntervalDays(), false, today);
            if (status == SectionStatus.LOCKED) {
                continue; // not released yet — no deadline pressure
            }
            LocalDate deadline = DripCalculator.deadlineAt(effStart, idx,
                    course.getVideosPerRelease(), course.getReleaseIntervalDays());
            int daysUntil = (int) ChronoUnit.DAYS.between(today, deadline);

            if (status == SectionStatus.OVERDUE) {
                // The alert names the current lesson but carries the series' full overdue total.
                int total = ProgressCalculationService.overdueLessons(course, sections.size(), idx, effStart, today);
                out.add(build("overdue", employee, course, sec, daysUntil, includeName, Math.max(1, total)));
            } else if (status == SectionStatus.ACTIVE && daysUntil <= dueSoonWindowDays) {
                out.add(build("due-soon", employee, course, sec, daysUntil, includeName, 0));
            }
        }
        return out;
    }

    private AlertResponse build(String type, User e, Course c, Section s, int daysUntil, boolean includeName,
                                int overdueInSeries) {
        String id = "alert-" + type + "-" + e.getId() + "-" + c.getSlug() + "-" + s.getPosition();
        String name = includeName ? e.getFullName() : null;
        String title;
        String body;
        if ("overdue".equals(type)) {
            int overdue = Math.max(1, -daysUntil);
            String days = overdue + " day" + (overdue == 1 ? "" : "s") + " overdue";
            title = includeName ? e.getFullName() + " has an overdue lesson" : "Lesson overdue";
            body = c.getTitle() + " · " + s.getTitle() + " — " + days
                    + (overdueInSeries > 1 ? " (" + overdueInSeries + " overdue in total)" : "") + ".";
        } else {
            String when = daysUntil <= 0 ? "due today"
                    : "due in " + daysUntil + " day" + (daysUntil == 1 ? "" : "s");
            title = includeName ? e.getFullName() + " has a lesson due soon" : "Lesson due soon";
            body = c.getTitle() + " · " + s.getTitle() + " — " + when + ".";
        }
        return new AlertResponse(id, type, title, body,
                e.getId().toString(), name,
                c.getSlug(), c.getTitle(), s.getPosition(), s.getTitle(), daysUntil, overdueInSeries);
    }
}
