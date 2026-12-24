package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizAttempt;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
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
        return org(scope(companyId, department));
    }

    private OrgKpi org(Scope sc) {
        List<EmployeeSummaryView> summaries = sc.summaries();
        List<EmployeeSummaryView> active = active(summaries);
        int total = summaries.size();
        int avg = avg(summaries.stream().map(EmployeeSummaryView::overallPercent).toList());
        int onPace = count(active, "on-pace");
        int atRisk = count(active, "at-risk");
        int completedAll = count(active, "completed-all");
        int overdue = active.stream().mapToInt(EmployeeSummaryView::totalOverdue).sum();
        return new OrgKpi(total, avg, onPace, atRisk, completedAll, overdue, total - active.size());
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
        return byCourse(scope(companyId, department));
    }

    private List<CourseAvgRow> byCourse(Scope sc) {
        List<EmployeeSummaryView> summaries = sc.summaries();
        List<CourseAvgRow> rows = new ArrayList<>();
        for (Course c : sc.courses()) {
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
            int open = (int) active(summaries).stream()
                    .map(s -> slot(s, c.getSlug()))
                    .flatMap(Optional::stream)
                    .filter(p -> !"locked".equals(p.pace()))
                    .count();
            rows.add(new CourseAvgRow(c.getSlug(), c.getTitle(), shortLabel(c), avg(percents), open));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public List<FunnelRow> funnel(UUID companyId, String department) {
        return funnel(scope(companyId, department));
    }

    private List<FunnelRow> funnel(Scope sc) {
        List<EmployeeSummaryView> summaries = sc.summaries();
        List<FunnelRow> rows = new ArrayList<>();
        for (Course c : sc.courses()) {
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
        return statusSplit(scope(companyId, department));
    }

    private List<StatusSlice> statusSplit(Scope sc) {
        List<EmployeeSummaryView> summaries = active(sc.summaries());
        return List.of(
                new StatusSlice("on-pace", "On pace", count(summaries, "on-pace")),
                new StatusSlice("at-risk", "At risk", count(summaries, "at-risk")),
                new StatusSlice("completed-all", "Completed all", count(summaries, "completed-all")));
    }

    @Transactional(readOnly = true)
    public List<DeptRow> byDepartment(UUID companyId, String department) {
        return byDepartment(scope(companyId, department));
    }

    private List<DeptRow> byDepartment(Scope sc) {
        List<EmployeeSummaryView> summaries = sc.summaries();
        // Across companies, group by the standard (catalogue) name so each company's copy of
        // e.g. Engineering lands in one row even where a company renamed it locally.
        boolean crossCompany = sc.crossCompany();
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
                count(active(list), "at-risk"),
                list.size())));
        rows.sort(Comparator.comparingInt(DeptRow::avg).reversed());
        return rows;
    }

    @Transactional(readOnly = true)
    public List<BucketRow> distribution(UUID companyId, String department) {
        return distribution(scope(companyId, department));
    }

    private List<BucketRow> distribution(Scope sc) {
        String[] labels = {"0–20", "21–40", "41–60", "61–80", "81–100"};
        int[] counts = new int[labels.length];
        for (EmployeeSummaryView s : sc.summaries()) {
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
        return overdueByCourse(scope(companyId, department));
    }

    private List<OverdueRow> overdueByCourse(Scope sc) {
        List<EmployeeSummaryView> summaries = sc.summaries();
        List<OverdueRow> rows = new ArrayList<>();
        for (Course c : sc.courses()) {
            if (summaries.stream().noneMatch(s -> slot(s, c.getSlug()).isPresent())) {
                continue; // course not in any in-scope company's curriculum
            }
            int overdue = active(summaries).stream()
                    .mapToInt(s -> slot(s, c.getSlug()).map(CourseProgressView::overdueCount).orElse(0))
                    .sum();
            rows.add(new OverdueRow(c.getSlug(), c.getTitle(), shortLabel(c), overdue));
        }
        return rows;
    }

    @Transactional(readOnly = true)
    public List<VelocityPoint> velocity(UUID companyId, String department, int weeks) {
        return velocity(scope(companyId, department), weeks);
    }

    private List<VelocityPoint> velocity(Scope sc, int weeks) {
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
        List<UUID> scopeIds = new ArrayList<>(sc.ids());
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
        return quizStats(scope(companyId, department));
    }

    private List<QuizStatRow> quizStats(Scope sc) {
        Set<UUID> scopeIds = sc.ids();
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
        return atRisk(scope(companyId, department), limit);
    }

    private List<AtRiskRow> atRisk(Scope sc, int limit) {
        return active(sc.summaries()).stream()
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

    /**
     * Every dashboard figure for one scope from a single progress calculation. The
     * dashboard used to ask for each figure separately, recomputing everyone's progress
     * each time; for a large company that is the difference between one pass and ten.
     */
    @Transactional(readOnly = true)
    public AnalyticsBundle bundle(UUID companyId, String department, int weeks, int atRiskLimit) {
        Scope sc = scope(companyId, department);
        return new AnalyticsBundle(org(sc), byCourse(sc), funnel(sc), statusSplit(sc), byDepartment(sc),
                distribution(sc), overdueByCourse(sc), velocity(sc, weeks), quizStats(sc), atRisk(sc, atRiskLimit));
    }

    /** Company / department pairs that have employees in scope: the dashboards' filter options. */
    @Transactional(readOnly = true)
    public List<FilterOption> filterOptions(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        return userRepository.employeeCompanyDepartments(scope).stream()
                .map(r -> new FilterOption(String.valueOf(r[0]), (String) r[1], (String) r[2]))
                .toList();
    }

    /** Every published course's team totals and per-lesson status for the company in scope. */
    @Transactional(readOnly = true)
    public List<CourseTeamRow> courses(UUID companyId) {
        CourseScope cs = courseScope(companyId);
        return cs.courses().stream().map(c -> courseTeam(c, cs)).filter(r -> r.enrolled() > 0).toList();
    }

    /** One course's team view, with at most {@code teamLimit} people (least progress first). */
    @Transactional(readOnly = true)
    public CourseTeamDetail course(UUID companyId, String slug, int teamLimit) {
        CourseScope cs = courseScope(companyId);
        Course course = cs.courses().stream().filter(c -> c.getSlug().equals(slug)).findFirst()
                .orElseThrow(() -> com.viralgaraj.lms.common.exception.ResourceNotFoundException.of("Series", slug));
        List<TeamMemberRow> team = new ArrayList<>();
        for (EmployeeSummaryView s : cs.summaries()) {
            slot(s, slug).ifPresent(p -> team.add(new TeamMemberRow(
                    s.employee().getId().toString(), s.employee().getFullName(),
                    s.employee().getDepartment() != null ? s.employee().getDepartment().getName() : "Unassigned",
                    p.percent(), p.pace())));
        }
        team.sort(Comparator.comparingInt(TeamMemberRow::percent).thenComparing(TeamMemberRow::name));
        int limit = Math.max(1, Math.min(teamLimit, 1_000));
        return new CourseTeamDetail(courseTeam(course, cs), team.size() > limit ? List.copyOf(team.subList(0, limit)) : team, team.size());
    }

    /** Employees, one shared progress prefetch, and their summaries: computed once for all courses. */
    private record CourseScope(List<User> employees, ProgressCalculationService.Batch batch,
                               List<EmployeeSummaryView> summaries, List<Course> courses, LocalDate today) {
    }

    private CourseScope courseScope(UUID companyId) {
        List<Course> courses = Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc());
        List<User> employees = scopedEmployees(companyId, null);
        LocalDate today = LocalDate.now();
        ProgressCalculationService.Batch batch = progressCalculationService.prefetch(employees);
        List<EmployeeSummaryView> summaries = employees.stream()
                .map(u -> progressCalculationService.summarize(u, courses, today, batch)).toList();
        return new CourseScope(employees, batch, summaries, courses, today);
    }

    private CourseTeamRow courseTeam(Course course, CourseScope cs) {
        int enrolled = 0;
        int completed = 0;
        int inProgress = 0;
        int notStarted = 0;
        int atRisk = 0;
        int percentSum = 0;
        List<Section> lessons = null;
        int[] done = null;
        int[] overdue = null;
        int[] notReleased = null;
        for (EmployeeSummaryView s : cs.summaries()) {
            Optional<CourseProgressView> slot = slot(s, course.getSlug());
            if (slot.isEmpty()) {
                continue; // not in this person's company curriculum
            }
            CourseProgressView p = slot.get();
            boolean active = isActive(s);
            enrolled++;
            percentSum += p.percent();
            switch (p.pace()) {
                case "complete" -> completed++;
                case "behind" -> {
                    inProgress++;
                    if (active) {
                        atRisk++;
                    }
                }
                case "not-started", "locked" -> notStarted++;
                default -> inProgress++;
            }
            User u = s.employee();
            List<Section> sections = cs.batch().curriculum(course, u.getCompany() != null ? u.getCompany().getId() : null);
            if (lessons == null) {
                lessons = sections;
                done = new int[sections.size()];
                overdue = new int[sections.size()];
                notReleased = new int[sections.size()];
            }
            LocalDate effStart = cs.batch().seriesStart(u, course);
            for (int i = 0; i < Math.min(sections.size(), lessons.size()); i++) {
                if (i < p.completed()) {
                    done[i]++;
                    continue;
                }
                if (effStart == null) {
                    notReleased[i]++; // the series before it isn't finished yet
                    continue;
                }
                SectionStatus st = DripCalculator.status(effStart, i, course.getVideosPerRelease(),
                        course.getReleaseIntervalDays(), false, cs.today());
                if (st == SectionStatus.OVERDUE) {
                    if (active) {
                        overdue[i]++;
                    }
                } else if (st == SectionStatus.LOCKED) {
                    notReleased[i]++;
                }
            }
        }
        List<LessonTeamRow> rows = new ArrayList<>();
        if (lessons != null) {
            for (int i = 0; i < lessons.size(); i++) {
                rows.add(new LessonTeamRow(i + 1, lessons.get(i).getTitle(), done[i], overdue[i], notReleased[i], enrolled));
            }
        }
        return new CourseTeamRow(course.getSlug(), course.getTitle(), course.getPhase(), enrolled, completed, inProgress,
                notStarted, atRisk, enrolled == 0 ? 0 : Math.round((float) percentSum / enrolled), rows);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    /** The employees in view, their progress summaries, and the published courses: computed once per request. */
    private record Scope(List<User> employees, List<EmployeeSummaryView> summaries, Set<UUID> ids,
                         boolean crossCompany, List<Course> courses) {
    }

    private Scope scope(UUID companyId, String department) {
        List<Course> courses = Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc());
        List<User> employees = scopedEmployees(companyId, department);
        List<EmployeeSummaryView> summaries = progressCalculationService.summarizeAll(employees, courses, LocalDate.now());
        return new Scope(employees, summaries, employees.stream().map(User::getId).collect(Collectors.toSet()),
                SecurityUtils.resolveCompanyScope(companyId) == null, courses);
    }

    /**
     * Employees in scope. ADMIN → all (or one company via {@code companyId});
     * HR/EMPLOYEE → own company. Optionally narrowed to one {@code department}.
     * Pending access requests aren't employees yet, so they're left out (as on the roster).
     */
    private List<User> scopedEmployees(UUID companyId, String department) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        List<User> employees = (scope == null
                ? userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)
                : userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(scope, Role.EMPLOYEE))
                .stream().filter(u -> !u.isAwaitingApproval()).toList();
        if (department != null && !department.isBlank()) {
            employees = employees.stream()
                    .filter(u -> u.getDepartment() != null
                            && (u.getDepartment().getName().equalsIgnoreCase(department)
                                || u.getDepartment().standardName().equalsIgnoreCase(department)))
                    .toList();
        }
        return employees;
    }

    private Optional<CourseProgressView> slot(EmployeeSummaryView s, String slug) {
        return s.perCourse().stream().filter(p -> p.courseSlug().equals(slug)).findFirst();
    }

    private static String shortLabel(Course c) {
        return "P" + c.getPhase();
    }

    /**
     * Only active accounts count toward risk: at risk, on pace, overdue and alerts.
     * Invited employees can't sign in yet and deactivated ones can't learn, so they
     * would otherwise show as "at risk" forever. They still count in headcount and progress.
     */
    private static boolean isActive(EmployeeSummaryView s) {
        return s.employee().getStatus() == UserStatus.ACTIVE;
    }

    private static List<EmployeeSummaryView> active(List<EmployeeSummaryView> summaries) {
        return summaries.stream().filter(AnalyticsService::isActive).toList();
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
