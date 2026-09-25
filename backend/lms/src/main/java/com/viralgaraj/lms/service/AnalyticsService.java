package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizAttempt;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.AnalyticsDtos.*;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.ProgressCalculationService.CourseProgressView;
import com.viralgaraj.lms.service.ProgressCalculationService.EmployeeSummaryView;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AnalyticsService {

    private static final DateTimeFormatter WEEK_LABEL = DateTimeFormatter.ofPattern("MMM d", Locale.ENGLISH);

    private final UserRepository userRepository;
    private final CompanyRepository companyRepository;
    private final CourseRepository courseRepository;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository attemptRepository;
    private final VideoProgressRepository videoProgressRepository;
    private final ProgressCalculationService progressCalculationService;

    @Transactional(readOnly = true)
    public OrgKpi org(UUID companyId, String department) {
        List<EmployeeSummaryView> summaries = summaries(companyId, department);
        int total = summaries.size();
        int avg = avg(summaries.stream().map(EmployeeSummaryView::overallPercent).toList());
        int onPace = (int) summaries.stream().filter(s -> s.status().equals("on-pace")).count();
        int atRisk = (int) summaries.stream().filter(s -> s.status().equals("at-risk")).count();
        int completedAll = (int) summaries.stream().filter(s -> s.status().equals("completed-all")).count();
        int overdue = summaries.stream().mapToInt(EmployeeSummaryView::totalOverdue).sum();
        return new OrgKpi(total, avg, onPace, atRisk, completedAll, overdue);
    }

    /** Admin-only: every company's headline numbers, for side-by-side benchmarking. */
    @Transactional(readOnly = true)
    public List<CompanyRow> byCompany() {
        return companyRepository.findAll().stream()
                .sorted(Comparator.comparing(c -> c.getName().toLowerCase(Locale.ROOT)))
                .map(c -> {
                    OrgKpi k = org(c.getId(), null);
                    return new CompanyRow(c.getId().toString(), c.getName(), c.isActive(), k.totalEmployees(),
                            k.avgProgress(), k.onPace(), k.atRisk(), k.completedAll(), k.overdueSections());
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CourseAvgRow> byCourse(UUID companyId, String department) {
        List<EmployeeSummaryView> summaries = summaries(companyId, department);
        List<CourseAvgRow> rows = new ArrayList<>();
        for (Course c : Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc())) {
            // Average only over employees whose company curriculum includes the
            // course; a course nobody in scope takes is omitted, not shown as 0%.
            List<Integer> percents = summaries.stream()
                    .map(s -> slot(s, c.getSlug()))
                    .flatMap(Optional::stream)
                    .map(CourseProgressView::percent)
                    .toList();
            if (percents.isEmpty()) {
                continue;
            }
            rows.add(new CourseAvgRow(c.getSlug(), c.getTitle(), shortLabel(c), avg(percents)));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public List<FunnelRow> funnel(UUID companyId, String department) {
        List<EmployeeSummaryView> summaries = summaries(companyId, department);
        List<FunnelRow> rows = new ArrayList<>();
        for (Course c : Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc())) {
            int completed = 0;
            int inProgress = 0;
            int notStarted = 0;
            for (EmployeeSummaryView s : summaries) {
                Optional<CourseProgressView> slot = slot(s, c.getSlug());
                if (slot.isEmpty()) {
                    continue;
                }
                String pace = slot.get().pace();
                if (pace.equals("complete")) {
                    completed++;
                } else if (pace.equals("not-started") || pace.equals("locked")) {
                    notStarted++;
                } else {
                    inProgress++;
                }
            }
            if (completed + inProgress + notStarted == 0) {
                continue; // course not in any in-scope company's curriculum
            }
            rows.add(new FunnelRow(c.getSlug(), c.getTitle(), shortLabel(c), completed, inProgress, notStarted));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public List<StatusSlice> statusSplit(UUID companyId, String department) {
        List<EmployeeSummaryView> summaries = summaries(companyId, department);
        return List.of(
                new StatusSlice("on-pace", "On pace", count(summaries, "on-pace")),
                new StatusSlice("at-risk", "At risk", count(summaries, "at-risk")),
                new StatusSlice("completed-all", "Completed all", count(summaries, "completed-all")));
    }

    @Transactional(readOnly = true)
    public List<DeptRow> byDepartment(UUID companyId, String department) {
        List<EmployeeSummaryView> summaries = summaries(companyId, department);
        // Across companies, group by the standard (catalogue) name so each company's copy of
        // e.g. Engineering lands in one row even where a company renamed it locally.
        boolean crossCompany = SecurityUtils.resolveCompanyScope(companyId) == null;
        Map<String, List<EmployeeSummaryView>> byDept = new LinkedHashMap<>();
        for (EmployeeSummaryView s : summaries) {
            Department d = s.employee().getDepartment();
            String dept = d == null ? "Unassigned" : crossCompany ? d.standardName() : d.getName();
            byDept.computeIfAbsent(dept, k -> new ArrayList<>()).add(s);
        }
        List<DeptRow> rows = new ArrayList<>();
        byDept.forEach((dept, list) -> rows.add(new DeptRow(
                dept,
                avg(list.stream().map(EmployeeSummaryView::overallPercent).toList()),
                (int) list.stream().filter(s -> s.status().equals("at-risk")).count(),
                list.size())));
        rows.sort(Comparator.comparingInt(DeptRow::avg).reversed());
        return rows;
    }

    @Transactional(readOnly = true)
    public List<BucketRow> distribution(UUID companyId, String department) {
        String[] labels = {"0–20", "21–40", "41–60", "61–80", "81–100"};
        int[] counts = new int[labels.length];
        for (EmployeeSummaryView s : summaries(companyId, department)) {
            counts[bucketIndex(s.overallPercent())]++;
        }
        List<BucketRow> rows = new ArrayList<>();
        for (int i = 0; i < labels.length; i++) {
            rows.add(new BucketRow(labels[i], counts[i]));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public List<OverdueRow> overdueByCourse(UUID companyId, String department) {
        List<EmployeeSummaryView> summaries = summaries(companyId, department);
        List<OverdueRow> rows = new ArrayList<>();
        for (Course c : Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc())) {
            if (summaries.stream().noneMatch(s -> slot(s, c.getSlug()).isPresent())) {
                continue; // course not in any in-scope company's curriculum
            }
            int overdue = summaries.stream()
                    .mapToInt(s -> slot(s, c.getSlug()).map(CourseProgressView::overdueCount).orElse(0))
                    .sum();
            rows.add(new OverdueRow(c.getSlug(), c.getTitle(), shortLabel(c), overdue));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public List<VelocityPoint> velocity(UUID companyId, String department, int weeks) {
        int span = Math.max(1, weeks);
        ZoneId zone = ZoneId.systemDefault();
        LocalDate today = LocalDate.now(zone);
        // Rolling 7-day buckets ending today (inclusive), oldest first: the last
        // bucket is [today-6, today], not just today.
        List<LocalDate> weekStarts = new ArrayList<>();
        for (int i = span - 1; i >= 0; i--) {
            weekStarts.add(today.minusDays(7L * i + 6));
        }

        // Only the in-scope employees' completions inside the charted weeks.
        List<UUID> scopeIds = new ArrayList<>(scopedEmployeeIds(companyId, department));
        Instant since = weekStarts.get(0).atStartOfDay(zone).toInstant();
        List<Instant> completions = new ArrayList<>();
        for (int i = 0; i < scopeIds.size(); i += 5_000) {
            for (Object[] row : videoProgressRepository.findCompletionTimes(
                    scopeIds.subList(i, Math.min(scopeIds.size(), i + 5_000)), since)) {
                completions.add((Instant) row[1]);
            }
        }

        List<VelocityPoint> points = new ArrayList<>();
        for (int i = 0; i < weekStarts.size(); i++) {
            LocalDate start = weekStarts.get(i);
            LocalDate end = start.plusDays(7);
            int lessons = (int) completions.stream()
                    .map(inst -> inst.atZone(zone).toLocalDate())
                    .filter(d -> !d.isBefore(start) && d.isBefore(end))
                    .count();
            points.add(new VelocityPoint(start.format(WEEK_LABEL), lessons));
        }
        return points;
    }

    @Transactional(readOnly = true)
    public List<QuizStatRow> quizStats(UUID companyId, String department) {
        Set<UUID> scopeIds = scopedEmployeeIds(companyId, department);
        List<QuizStatRow> rows = new ArrayList<>();
        for (Quiz quiz : quizRepository.findAll()) {
            List<QuizAttempt> attempts = attemptRepository.findByQuiz(quiz).stream()
                    .filter(a -> a.getUser() != null && scopeIds.contains(a.getUser().getId()))
                    .toList();
            // Group by user to derive first-time pass rate + average attempts.
            Map<UUID, List<QuizAttempt>> byUser = attempts.stream()
                    .collect(Collectors.groupingBy(a -> a.getUser().getId()));
            int users = byUser.size();
            if (users == 0) {
                continue; // no attempts in this scope, nothing meaningful to chart
            }
            long firstTryPasses = byUser.values().stream()
                    .filter(list -> list.stream()
                            .min(Comparator.comparingInt(QuizAttempt::getAttemptNumber))
                            .map(QuizAttempt::isPassed).orElse(false))
                    .count();
            int passRate = users == 0 ? 0 : (int) Math.round(firstTryPasses * 100.0 / users);
            double avgAttempts = users == 0 ? 0
                    : Math.round((attempts.size() / (double) users) * 10) / 10.0;
            rows.add(new QuizStatRow(quiz.getTitle(), passRate, avgAttempts));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public List<AtRiskRow> atRisk(UUID companyId, String department, int limit) {
        return summaries(companyId, department).stream()
                .filter(s -> s.status().equals("at-risk"))
                .sorted(Comparator.comparingInt(EmployeeSummaryView::totalOverdue).reversed())
                .limit(Math.max(1, limit))
                .map(s -> new AtRiskRow(
                        s.employee().getId().toString(),
                        s.employee().getFullName(),
                        s.employee().getDepartment() != null ? s.employee().getDepartment().getName() : "Unassigned",
                        s.totalOverdue(),
                        s.overallPercent()))
                .toList();
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private List<EmployeeSummaryView> summaries(UUID companyId, String department) {
        List<Course> courses = Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc());
        LocalDate today = LocalDate.now();
        return progressCalculationService.summarizeAll(scopedEmployees(companyId, department), courses, today);
    }

    /**
     * Employees in scope. ADMIN → all (or one company via {@code companyId});
     * HR/EMPLOYEE → own company. Optionally narrowed to one {@code department}.
     */
    private List<User> scopedEmployees(UUID companyId, String department) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        List<User> employees = scope == null
                ? userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)
                : userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(scope, Role.EMPLOYEE);
        if (department != null && !department.isBlank()) {
            employees = employees.stream()
                    .filter(u -> u.getDepartment() != null
                            && (u.getDepartment().getName().equalsIgnoreCase(department)
                                || u.getDepartment().standardName().equalsIgnoreCase(department)))
                    .toList();
        }
        return employees;
    }

    /** IDs of the employees in scope (company + department). */
    private Set<UUID> scopedEmployeeIds(UUID companyId, String department) {
        return scopedEmployees(companyId, department).stream().map(User::getId).collect(Collectors.toSet());
    }

    private Optional<CourseProgressView> slot(EmployeeSummaryView s, String slug) {
        return s.perCourse().stream().filter(p -> p.courseSlug().equals(slug)).findFirst();
    }

    private static String shortLabel(Course c) {
        return "P" + c.getPhase();
    }

    private int count(List<EmployeeSummaryView> summaries, String status) {
        return (int) summaries.stream().filter(s -> s.status().equals(status)).count();
    }

    private int avg(List<Integer> nums) {
        if (nums.isEmpty()) {
            return 0;
        }
        return Math.round((float) nums.stream().mapToInt(Integer::intValue).sum() / nums.size());
    }

    private int bucketIndex(int percent) {
        if (percent <= 20) {
            return 0;
        }
        if (percent <= 40) {
            return 1;
        }
        if (percent <= 60) {
            return 2;
        }
        if (percent <= 80) {
            return 3;
        }
        return 4;
    }
}
