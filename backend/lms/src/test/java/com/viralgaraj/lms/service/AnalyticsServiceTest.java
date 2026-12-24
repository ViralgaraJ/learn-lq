package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.AnalyticsDtos.*;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import com.viralgaraj.lms.service.ProgressCalculationService.CourseProgressView;
import com.viralgaraj.lms.service.ProgressCalculationService.EmployeeSummaryView;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AnalyticsServiceTest {

    @Mock UserRepository userRepository;
    @Mock com.viralgaraj.lms.repository.CompanyRepository companyRepository;
    @Mock CourseRepository courseRepository;
    @Mock QuizRepository quizRepository;
    @Mock QuizAttemptRepository attemptRepository;
    @Mock VideoProgressRepository videoProgressRepository;
    @Mock ProgressCalculationService progressCalculationService;
    @InjectMocks AnalyticsService analyticsService;

    private final Company acme = Fixtures.company("Acme");

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    private CourseProgressView cpv(String slug, int percent, int overdue, String pace) {
        return new CourseProgressView(slug, slug + " title", "P1", 0, 2, percent, overdue, pace);
    }

    private EmployeeSummaryView view(User u, String status, int percent, int overdue, CourseProgressView... perCourse) {
        return new EmployeeSummaryView(u, List.of(perCourse), percent, overdue, status);
    }

    @org.junit.jupiter.api.BeforeEach
    @SuppressWarnings("unchecked")
    void batchSummaries() {
        // The service summarizes everyone at once; answer from the per-employee stubs.
        lenient().when(progressCalculationService.summarizeAll(any(), any(), any())).thenAnswer(inv ->
                ((List<User>) inv.getArgument(0)).stream()
                        .map(u -> progressCalculationService.summarize(u, inv.getArgument(1), inv.getArgument(2)))
                        .toList());
    }

    /** Completion times the velocity query returns: only the requested users, since the given instant. */
    @SuppressWarnings("unchecked")
    private void stubCompletions(List<VideoProgress> completed) {
        when(videoProgressRepository.findCompletionTimes(any(), any())).thenAnswer(inv -> {
            java.util.Collection<java.util.UUID> ids = inv.getArgument(0);
            Instant since = inv.getArgument(1);
            return completed.stream()
                    .filter(vp -> ids.contains(vp.getUser().getId()) && !vp.getCompletedAt().isBefore(since))
                    .map(vp -> new Object[] {vp.getUser().getId(), vp.getCompletedAt()})
                    .toList();
        });
    }

    /** Stub the admin's "all employees" fetch + per-employee summaries. */
    private void stubSummaries(List<EmployeeSummaryView> views) {
        List<User> employees = views.stream().map(EmployeeSummaryView::employee).toList();
        lenient().when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of());
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(employees);
        for (EmployeeSummaryView v : views) {
            lenient().when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(v.employee()), any(), any()))
                    .thenReturn(v);
        }
    }

    @Test
    void orgKpiAggregatesStatusesAndOverdue() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "Ann");
        User b = Fixtures.employee(acme, "Bob");
        stubSummaries(List.of(view(a, "on-pace", 80, 0), view(b, "at-risk", 40, 3)));

        OrgKpi kpi = analyticsService.org(null, null);
        assertThat(kpi.totalEmployees()).isEqualTo(2);
        assertThat(kpi.avgProgress()).isEqualTo(60);
        assertThat(kpi.onPace()).isEqualTo(1);
        assertThat(kpi.atRisk()).isEqualTo(1);
        assertThat(kpi.overdueSections()).isEqualTo(3);
        assertThat(kpi.notActive()).isZero();
    }

    @Test
    void riskCountsActiveAccountsOnlyAndPendingRequestsAreNotEmployees() {
        TestSecurity.asAdmin();
        User active = Fixtures.employee(acme, "Ann");
        User deactivated = Fixtures.employee(acme, "Bob");
        deactivated.setStatus(com.viralgaraj.lms.domain.enums.UserStatus.INACTIVE);
        User invited = Fixtures.employee(acme, "Cid");
        invited.setStatus(com.viralgaraj.lms.domain.enums.UserStatus.PENDING);
        User request = Fixtures.employee(acme, "Dee");
        request.setStatus(com.viralgaraj.lms.domain.enums.UserStatus.PENDING);
        request.setAwaitingApproval(true);
        stubSummaries(List.of(view(active, "at-risk", 40, 2), view(deactivated, "at-risk", 10, 5),
                view(invited, "at-risk", 0, 4), view(request, "at-risk", 0, 4)));

        OrgKpi kpi = analyticsService.org(null, null);
        assertThat(kpi.totalEmployees()).isEqualTo(3); // the pending request isn't counted
        assertThat(kpi.atRisk()).isEqualTo(1);
        assertThat(kpi.overdueSections()).isEqualTo(2);
        assertThat(kpi.notActive()).isEqualTo(2);
        assertThat(kpi.onPace() + kpi.atRisk() + kpi.completedAll() + kpi.notActive()).isEqualTo(kpi.totalEmployees());
        assertThat(analyticsService.atRisk(null, null, 10)).extracting(AtRiskRow::name).containsExactly("Ann");
    }

    @Test
    void byCompanyReturnsOneRowPerCompanySortedByName() {
        TestSecurity.asAdmin();
        Company zed = Fixtures.company("Zed");
        User ann = Fixtures.employee(acme, "Ann");
        User zoe = Fixtures.employee(zed, "Zoe");
        lenient().when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of());
        when(companyRepository.findAll()).thenReturn(List.of(zed, acme));
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE)).thenReturn(List.of(ann));
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(zed.getId(), Role.EMPLOYEE)).thenReturn(List.of(zoe));
        lenient().when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(ann), any(), any()))
                .thenReturn(view(ann, "on-pace", 80, 0));
        lenient().when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(zoe), any(), any()))
                .thenReturn(view(zoe, "at-risk", 30, 4));

        List<CompanyRow> rows = analyticsService.byCompany();

        assertThat(rows).extracting(CompanyRow::name).containsExactly(acme.getName(), "Zed");
        assertThat(rows.get(0).avgProgress()).isEqualTo(80);
        assertThat(rows.get(1).atRisk()).isEqualTo(1);
        assertThat(rows.get(1).overdueSections()).isEqualTo(4);
    }

    @Test
    void statusSplitCountsEachBucket() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "Ann");
        User b = Fixtures.employee(acme, "Bob");
        stubSummaries(List.of(view(a, "on-pace", 50, 0), view(b, "completed-all", 100, 0)));

        List<StatusSlice> split = analyticsService.statusSplit(null, null);
        assertThat(split).extracting(StatusSlice::value).containsExactly(1, 0, 1); // on-pace, at-risk, completed-all
    }

    @Test
    void byCourseAveragesPercentPerCourse() {
        TestSecurity.asAdmin();
        Course c1 = Fixtures.course("c1", 1, null, 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(c1));
        User a = Fixtures.employee(acme, "Ann");
        User b = Fixtures.employee(acme, "Bob");
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(a, b));
        when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(a), any(), any()))
                .thenReturn(view(a, "on-pace", 50, 0, cpv("c1", 50, 0, "on-pace")));
        when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(b), any(), any()))
                .thenReturn(view(b, "on-pace", 100, 0, cpv("c1", 100, 0, "complete")));

        List<CourseAvgRow> rows = analyticsService.byCourse(null, null);
        assertThat(rows).singleElement().extracting(CourseAvgRow::avg).isEqualTo(75);
    }

    /** H2: a series nobody has open yet reports open = 0, so HR doesn't flag it as behind. */
    @Test
    void byCourseCountsTheEmployeesEachSeriesIsOpenTo() {
        TestSecurity.asAdmin();
        Course first = Fixtures.course("first", 1, null, 2);
        Course later = Fixtures.course("later", 2, null, 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(first, later));
        User a = Fixtures.employee(acme, "Ann");
        User b = Fixtures.employee(acme, "Bob");
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(a, b));
        when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(a), any(), any()))
                .thenReturn(view(a, "on-pace", 25, 0, cpv("first", 50, 0, "on-pace"), cpv("later", 0, 0, "locked")));
        when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(b), any(), any()))
                .thenReturn(view(b, "on-pace", 0, 0, cpv("first", 0, 0, "not-started"), cpv("later", 0, 0, "locked")));

        List<CourseAvgRow> rows = analyticsService.byCourse(null, null);
        assertThat(rows).extracting(r -> r.slug() + ":" + r.avg() + ":" + r.open())
                .containsExactly("first:25:2", "later:0:0");
    }

    @Test
    void distributionBucketsByPercent() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "Ann");
        User b = Fixtures.employee(acme, "Bob");
        stubSummaries(List.of(view(a, "on-pace", 10, 0), view(b, "on-pace", 95, 0)));

        List<BucketRow> buckets = analyticsService.distribution(null, null);
        assertThat(buckets.get(0).count()).isEqualTo(1);  // 0–20
        assertThat(buckets.get(4).count()).isEqualTo(1);  // 81–100
    }

    @Test
    void byDepartmentGroupsAndAverages() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "Ann");
        a.setDepartment(Department.builder().company(acme).name("Eng").build());
        User b = Fixtures.employee(acme, "Bob");
        b.setDepartment(Department.builder().company(acme).name("Eng").build());
        stubSummaries(List.of(view(a, "on-pace", 40, 0), view(b, "at-risk", 60, 1)));

        List<DeptRow> rows = analyticsService.byDepartment(null, null);
        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.department()).isEqualTo("Eng");
            assertThat(r.avg()).isEqualTo(50);
            assertThat(r.atRisk()).isEqualTo(1);
        });
    }

    @Test
    void overdueByCourseSumsOverdueCounts() {
        TestSecurity.asAdmin();
        Course c1 = Fixtures.course("c1", 1, null, 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(c1));
        User a = Fixtures.employee(acme, "Ann");
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(a));
        when(progressCalculationService.summarize(any(), any(), any()))
                .thenReturn(view(a, "at-risk", 20, 2, cpv("c1", 20, 2, "behind")));

        List<OverdueRow> rows = analyticsService.overdueByCourse(null, null);
        assertThat(rows).singleElement().extracting(OverdueRow::overdue).isEqualTo(2);
    }

    @Test
    void velocityCountsCompletionsInScopeByWeek() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "Ann");
        Section s = Fixtures.course("c", 1, null, 1).getSections().get(0);
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(a));
        stubCompletions(List.of(
                Fixtures.completedVideo(a, s, Instant.now())));   // this week

        List<VelocityPoint> points = analyticsService.velocity(null, null, 8);
        assertThat(points).hasSize(8);
        assertThat(points.get(7).lessons()).isEqualTo(1); // most recent bucket
    }

    @Test
    void quizStatsComputesFirstAttemptPassRate() {
        TestSecurity.asAdmin();
        User e1 = Fixtures.employee(acme, "E1");
        User e2 = Fixtures.employee(acme, "E2");
        User e3 = Fixtures.employee(acme, "E3");
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(e1, e2, e3));

        Course course = Fixtures.course("c", 1, null, 1);
        Quiz quiz = Fixtures.quiz(course, course.getSections().get(0), "Quiz", 60,
                com.viralgaraj.lms.domain.enums.QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findAll()).thenReturn(List.of(quiz));
        when(attemptRepository.findByQuiz(quiz)).thenReturn(List.of(
                Fixtures.attempt(e1, quiz, 1, 100, true),           // first-try pass
                Fixtures.attempt(e2, quiz, 1, 40, false),           // fail then pass -> not first-try
                Fixtures.attempt(e2, quiz, 2, 80, true),
                Fixtures.attempt(e3, quiz, 1, 100, true)));         // first-try pass

        List<QuizStatRow> rows = analyticsService.quizStats(null, null);
        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.passRate()).isEqualTo(67);        // 2 of 3 passed on first try
            assertThat(r.avgAttempts()).isEqualTo(1.3);    // 4 attempts / 3 users
        });
    }

    @Test
    void byCourseAndOverdueOmitCoursesNoInScopeEmployeeTakes() {
        TestSecurity.asAdmin();
        Course taken = Fixtures.course("taken", 1, null, 2);
        Course notTaken = Fixtures.course("not-taken", 2, null, 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(taken, notTaken));
        User a = Fixtures.employee(acme, "Ann");
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(a));
        when(progressCalculationService.summarize(any(), any(), any()))
                .thenReturn(view(a, "on-pace", 50, 0, cpv("taken", 50, 0, "on-pace")));

        assertThat(analyticsService.byCourse(null, null)).extracting(CourseAvgRow::slug).containsExactly("taken");
        assertThat(analyticsService.funnel(null, null)).extracting(FunnelRow::slug).containsExactly("taken");
        assertThat(analyticsService.overdueByCourse(null, null)).extracting(OverdueRow::slug).containsExactly("taken");
    }

    @Test
    void velocityLastBucketCoversPreviousSixDaysToo() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "Ann");
        Section s = Fixtures.course("c", 1, null, 1).getSections().get(0);
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(a));
        stubCompletions(List.of(
                Fixtures.completedVideo(a, s, Instant.now().minus(java.time.Duration.ofDays(4)))));

        List<VelocityPoint> points = analyticsService.velocity(null, null, 8);
        assertThat(points.get(7).lessons()).isEqualTo(1);
        assertThat(points.stream().mapToInt(VelocityPoint::lessons).sum()).isEqualTo(1);
    }

    @Test
    void quizStatsOmitsQuizzesWithoutAttemptsInScope() {
        TestSecurity.asAdmin();
        User e1 = Fixtures.employee(acme, "E1");
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(e1));
        Course course = Fixtures.course("c", 1, null, 1);
        Quiz quiz = Fixtures.quiz(course, course.getSections().get(0), "Quiz", 60,
                com.viralgaraj.lms.domain.enums.QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findAll()).thenReturn(List.of(quiz));
        when(attemptRepository.findByQuiz(quiz)).thenReturn(List.of());

        assertThat(analyticsService.quizStats(null, null)).isEmpty();
    }

    @Test
    void atRiskListsWorstFirstAndOnlyAtRisk() {
        TestSecurity.asAdmin();
        User a = Fixtures.employee(acme, "Ann");
        User b = Fixtures.employee(acme, "Bob");
        User c = Fixtures.employee(acme, "Cy");
        stubSummaries(List.of(view(a, "at-risk", 30, 2), view(b, "at-risk", 20, 5), view(c, "on-pace", 90, 0)));

        List<AtRiskRow> rows = analyticsService.atRisk(null, null, 6);
        assertThat(rows).extracting(AtRiskRow::name).containsExactly(b.getFullName(), a.getFullName());
        assertThat(rows.get(0).overdue()).isEqualTo(5);
    }

    @Test
    void courseTeamCountsEachLessonOnEveryonesOwnSchedule() {
        TestSecurity.asHr(acme.getId());
        Course course = Fixtures.course("c", 1, LocalDate.now().minusDays(365), 4); // default dates ignored
        User done = Fixtures.employee(acme, "Done");   // finished everything
        User late = Fixtures.employee(acme, "Late");   // started 30 days ago, nothing finished
        User fresh = Fixtures.employee(acme, "Fresh"); // starts today, nothing finished
        java.util.Map<User, LocalDate> starts = java.util.Map.of(done, LocalDate.now().minusDays(60),
                late, LocalDate.now().minusDays(30), fresh, LocalDate.now());
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(course));
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE))
                .thenReturn(List.of(done, late, fresh));
        when(progressCalculationService.prefetch(any())).thenReturn(ProgressCalculationService.Batch.of(
                starts::get, u -> java.util.Set.of(), (c, id) -> c.getSections()));
        when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(done), any(), any(), any()))
                .thenReturn(view(done, "completed-all", 100, 0, new CourseProgressView("c", "c title", "P1", 4, 4, 100, 0, "complete")));
        when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(late), any(), any(), any()))
                .thenReturn(view(late, "at-risk", 0, 4, new CourseProgressView("c", "c title", "P1", 0, 4, 0, 4, "behind")));
        when(progressCalculationService.summarize(org.mockito.ArgumentMatchers.eq(fresh), any(), any(), any()))
                .thenReturn(view(fresh, "on-pace", 0, 0, new CourseProgressView("c", "c title", "P1", 0, 4, 0, 0, "not-started")));

        CourseTeamRow row = analyticsService.courses(null).get(0);
        assertThat(row.enrolled()).isEqualTo(3);
        assertThat(row.completed()).isEqualTo(1);
        assertThat(row.atRisk()).isEqualTo(1);
        assertThat(row.notStarted()).isEqualTo(1);
        assertThat(row.averagePercent()).isEqualTo(33);
        // Lesson 1: Done finished it; Late is past its deadline; Fresh has it open (not overdue, not locked).
        assertThat(row.lessons().get(0)).isEqualTo(new LessonTeamRow(1, "Lesson 1", 1, 1, 0, 3));
        // Lesson 3 (second release, a week in): overdue for Late, not released yet for Fresh.
        assertThat(row.lessons().get(2)).isEqualTo(new LessonTeamRow(3, "Lesson 3", 1, 1, 1, 3));

        CourseTeamDetail detail = analyticsService.course(null, "c", 2);
        assertThat(detail.teamTotal()).isEqualTo(3);
        assertThat(detail.team()).extracting(TeamMemberRow::name).containsExactly("Fresh", "Late"); // least progress first
    }
}
