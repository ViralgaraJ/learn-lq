package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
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
import java.util.List;
import java.util.Set;
import java.util.UUID;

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

    /** Most alerts an HR / admin view gets at once; an employee always gets all of their own. */
    static final int DEFAULT_ORG_LIMIT = 500;
    static final int MAX_LIMIT = 2_000;

    /**
     * The caller's alerts, most urgent first, capped at {@code limit} (for HR and admins
     * {@link #DEFAULT_ORG_LIMIT} when none is given), with totals across all of them.
     */
    @Transactional(readOnly = true)
    public com.viralgaraj.lms.dto.AlertDtos.AlertPage alertPage(UUID companyId, Integer limit) {
        List<AlertResponse> all = alertsForCurrentUser(companyId);
        boolean employee = SecurityUtils.currentPrincipal().role() == Role.EMPLOYEE;
        int cap = limit != null ? Math.max(1, Math.min(limit, MAX_LIMIT)) : (employee ? Integer.MAX_VALUE : DEFAULT_ORG_LIMIT);
        int overdue = (int) all.stream().filter(a -> "overdue".equals(a.type())).count();
        return new com.viralgaraj.lms.dto.AlertDtos.AlertPage(
                all.size() > cap ? List.copyOf(all.subList(0, cap)) : all, all.size(), overdue, all.size() - overdue);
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
            UUID scope = SecurityUtils.resolveCompanyScope(companyId);
            // Active accounts only, like the deadline emails: invited employees can't sign in
            // yet and deactivated ones can't learn, so their lessons aren't something to chase.
            List<User> employees = (scope == null
                    ? userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)
                    : userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(scope, Role.EMPLOYEE))
                    .stream().filter(u -> u.getStatus() == UserStatus.ACTIVE).toList();
            // Everyone's schedule and progress in a few queries, not several per employee.
            ProgressCalculationService.Batch batch = progressCalculationService.prefetch(employees);
            for (User e : employees) {
                out.addAll(employeeAlerts(e, courses, today, true, dueSoonDays, batch));
            }
        }

        // Most urgent first: overdue (negative days) ascending, then soonest due.
        out.sort(Comparator.comparingInt(AlertResponse::daysUntilDeadline));
        return out;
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
        LocalDate programStart = batch.programStart(employee);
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
            LocalDate effStart = DripCalculator.effectiveStart(programStart, course.getPhase());
            SectionStatus status = DripCalculator.status(effStart, idx,
                    course.getVideosPerRelease(), course.getReleaseIntervalDays(), false, today);
            if (status == SectionStatus.LOCKED) {
                continue; // not released yet — no deadline pressure
            }
            LocalDate deadline = DripCalculator.deadlineAt(effStart, idx,
                    course.getVideosPerRelease(), course.getReleaseIntervalDays());
            int daysUntil = (int) ChronoUnit.DAYS.between(today, deadline);

            if (status == SectionStatus.OVERDUE) {
                out.add(build("overdue", employee, course, sec, daysUntil, includeName));
            } else if (status == SectionStatus.ACTIVE && daysUntil <= dueSoonWindowDays) {
                out.add(build("due-soon", employee, course, sec, daysUntil, includeName));
            }
        }
        return out;
    }

    private AlertResponse build(String type, User e, Course c, Section s, int daysUntil, boolean includeName) {
        String id = "alert-" + type + "-" + e.getId() + "-" + c.getSlug() + "-" + s.getPosition();
        String name = includeName ? e.getFullName() : null;
        String title;
        String body;
        if ("overdue".equals(type)) {
            int overdue = Math.max(1, -daysUntil);
            String days = overdue + " day" + (overdue == 1 ? "" : "s") + " overdue";
            title = includeName ? e.getFullName() + " has an overdue lesson" : "Lesson overdue";
            body = c.getTitle() + " · " + s.getTitle() + " — " + days + ".";
        } else {
            String when = daysUntil <= 0 ? "due today"
                    : "due in " + daysUntil + " day" + (daysUntil == 1 ? "" : "s");
            title = includeName ? e.getFullName() + " has a lesson due soon" : "Lesson due soon";
            body = c.getTitle() + " · " + s.getTitle() + " — " + when + ".";
        }
        return new AlertResponse(id, type, title, body,
                e.getId().toString(), name,
                c.getSlug(), c.getTitle(), s.getPosition(), s.getTitle(), daysUntil);
    }
}
