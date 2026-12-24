package com.viralgaraj.lms.service;

import java.util.stream.Collectors;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AlertNotificationServiceTest {

    @Mock UserRepository userRepository;
    @Mock CourseRepository courseRepository;
    @Mock VideoProgressRepository videoProgressRepository;
    @Mock ProgressCalculationService progressCalculationService;
    @Mock CompanyCatalogService companyCatalogService;
    @InjectMocks AlertNotificationService service;

    private final Company acme = Fixtures.company("Acme");

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(service, "dueSoonDays", 3);
        CatalogStubs.identity(companyCatalogService);
        // The service loads progress through a batch; build it from this test's stubs.
        lenient().when(progressCalculationService.prefetch(any())).thenAnswer(inv -> ProgressCalculationService.Batch.of(
                u -> progressCalculationService.programStartDate(u),
                u -> videoProgressRepository.findByUser(u).stream().filter(VideoProgress::isCompleted)
                        .map(vp -> vp.getSection().getId()).collect(Collectors.toSet()),
                companyCatalogService::effectiveSections));
    }

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    private void stubEmployee(User user, LocalDate programStart, Course course) {
        lenient().when(progressCalculationService.programStartDate(user)).thenReturn(programStart);
        lenient().when(videoProgressRepository.findByUser(user)).thenReturn(List.of()); // nothing completed
        lenient().when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(course));
    }

    @Test
    void employeeSeesOwnOverdueLessonWithoutName() {
        User me = Fixtures.employee(acme, "Mia");
        TestSecurity.asEmployee(me.getId(), acme.getId());
        when(userRepository.findById(me.getId())).thenReturn(Optional.of(me));
        // Phase 1, started 30 days ago, nothing done -> lesson 1 is overdue.
        stubEmployee(me, LocalDate.now().minusDays(30), Fixtures.course("c", 1, null, 3));

        List<AlertResponse> alerts = service.alertsForCurrentUser(null);
        assertThat(alerts).isNotEmpty();
        assertThat(alerts.get(0).type()).isEqualTo("overdue");
        assertThat(alerts.get(0).employeeName()).isNull();          // own feed
        assertThat(alerts.get(0).daysUntilDeadline()).isNegative();
    }

    /** S1: the alert names the current lesson but counts every overdue lesson, like analytics. */
    @Test
    void overdueAlertCarriesTheSameTotalAsAnalytics() {
        User me = Fixtures.employee(acme, "Hasini");
        TestSecurity.asEmployee(me.getId(), acme.getId());
        when(userRepository.findById(me.getId())).thenReturn(Optional.of(me));
        // 8 lessons, 2 a week, started 24 days ago: deadlines +7, +14, +21 have passed -> 6 overdue.
        Course course = Fixtures.course("c", 1, null, 8);
        LocalDate start = LocalDate.now().minusDays(24);
        stubEmployee(me, start, course);

        var page = service.alertPage(null, null);

        assertThat(page.items()).singleElement().satisfies(a -> {
            assertThat(a.sectionPosition()).isEqualTo(1);
            assertThat(a.overdueInSeries()).isEqualTo(6);
            assertThat(a.body()).contains("(6 overdue in total)");
        });
        assertThat(page.overdue()).isEqualTo(6);

        // The analytics summary, worked out by the real calculation, agrees.
        var calc = new ProgressCalculationService(null, null, null, null, null, null);
        var batch = ProgressCalculationService.Batch.of(u -> start, u -> java.util.Set.of(),
                (c, companyId) -> c.getSections().stream()
                        .sorted(java.util.Comparator.comparingInt(Section::getPosition)).toList());
        assertThat(calc.summarize(me, List.of(course), LocalDate.now(), batch).totalOverdue()).isEqualTo(6);
    }

    @Test
    void employeeSeesDueSoonLesson() {
        User me = Fixtures.employee(acme, "Mia");
        TestSecurity.asEmployee(me.getId(), acme.getId());
        when(userRepository.findById(me.getId())).thenReturn(Optional.of(me));
        // Phase 1 start 5 days ago -> lesson 1 deadline (start+7) is 2 days out.
        stubEmployee(me, LocalDate.now().minusDays(5), Fixtures.course("c", 1, null, 3));

        List<AlertResponse> alerts = service.alertsForCurrentUser(null);
        assertThat(alerts).singleElement().satisfies(a -> {
            assertThat(a.type()).isEqualTo("due-soon");
            assertThat(a.daysUntilDeadline()).isBetween(0, 3);
        });
    }

    @Test
    void lockedCourseProducesNoAlert() {
        User me = Fixtures.employee(acme, "Mia");
        TestSecurity.asEmployee(me.getId(), acme.getId());
        when(userRepository.findById(me.getId())).thenReturn(Optional.of(me));
        stubEmployee(me, LocalDate.now().plusDays(10), Fixtures.course("c", 1, null, 3)); // not started yet

        assertThat(service.alertsForCurrentUser(null)).isEmpty();
    }

    @Test
    void completedCourseProducesNoAlert() {
        User me = Fixtures.employee(acme, "Mia");
        TestSecurity.asEmployee(me.getId(), acme.getId());
        when(userRepository.findById(me.getId())).thenReturn(Optional.of(me));
        Course course = Fixtures.course("c", 1, null, 2);
        lenient().when(progressCalculationService.programStartDate(me)).thenReturn(LocalDate.now().minusDays(30));
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(course));
        when(videoProgressRepository.findByUser(me)).thenReturn(
                course.getSections().stream().map(s -> Fixtures.completedVideo(me, s, null)).toList());

        assertThat(service.alertsForCurrentUser(null)).isEmpty();
    }

    @Test
    void hrSeesCompanyEmployeeAlertsWithNames() {
        User emp = Fixtures.employee(acme, "Ravi");
        TestSecurity.asHr(acme.getId());
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE))
                .thenReturn(List.of(emp));
        stubEmployee(emp, LocalDate.now().minusDays(30), Fixtures.course("c", 1, null, 3));

        List<AlertResponse> alerts = service.alertsForCurrentUser(null);
        assertThat(alerts).isNotEmpty();
        assertThat(alerts.get(0).employeeName()).isEqualTo("Ravi");   // HR view carries the name
        assertThat(alerts.get(0).title()).contains("Ravi");
    }

    @Test
    void adminSeesAllEmployees() {
        User emp = Fixtures.employee(acme, "Ravi");
        TestSecurity.asAdmin();
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(List.of(emp));
        stubEmployee(emp, LocalDate.now().minusDays(30), Fixtures.course("c", 1, null, 3));
        assertThat(service.alertsForCurrentUser(null)).isNotEmpty();
    }

    /** An employee in {@code dept} whose single course started {@code daysAgo} days ago, nothing done. */
    private User employeeIn(Company company, com.viralgaraj.lms.domain.Department dept, String name,
                            int daysAgo, Course course) {
        User u = Fixtures.employee(company, name);
        u.setDepartment(dept);
        stubEmployee(u, LocalDate.now().minusDays(daysAgo), course);
        return u;
    }

    @Test
    void hrSummaryCountsOverdueAndDueSoonAndNamesTheWorstDepartments() {
        Course course = Fixtures.course("c", 1, null, 3);
        var eng = Fixtures.department(acme, "Engineering");
        var sales = Fixtures.department(acme, "Sales");
        // Lesson 1's deadline is start + 7: 30 days ago -> overdue, 8 days ago -> overdue since today,
        // 5 days ago -> due in 2 days.
        List<User> staff = List.of(
                employeeIn(acme, eng, "Ana", 30, course),
                employeeIn(acme, eng, "Ben", 8, course),
                employeeIn(acme, sales, "Cal", 30, course),
                employeeIn(acme, sales, "Dee", 5, course));
        TestSecurity.asHr(acme.getId());
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE)).thenReturn(staff);

        var summary = service.summary(null);

        // Lessons, not alerts: 2 lessons release at the start (deadline +7), the 3rd a week later
        // (deadline +14). Ana and Cal have all 3 overdue, Ben the first 2.
        assertThat(summary.overdueLessons()).isEqualTo(8);
        assertThat(summary.overdueEmployees()).isEqualTo(3);
        assertThat(summary.newlyOverdueLessons()).isEqualTo(1);
        assertThat(summary.dueSoonLessons()).isEqualTo(1);
        assertThat(summary.dueSoonEmployees()).isEqualTo(1);
        assertThat(summary.groupedBy()).isEqualTo("department");
        assertThat(summary.topGroups()).extracting(g -> g.name() + ":" + g.overdueEmployees())
                .containsExactly("Engineering:2", "Sales:1");
    }

    @Test
    void adminSummaryAcrossAllCompaniesGroupsByCompany() {
        Course course = Fixtures.course("c", 1, null, 3);
        Company globex = Fixtures.company("Globex");
        List<User> staff = List.of(
                employeeIn(acme, null, "Ana", 30, course),
                employeeIn(globex, null, "Ben", 30, course),
                employeeIn(globex, null, "Cal", 30, course));
        TestSecurity.asAdmin();
        when(userRepository.findByRoleOrderByFullNameAsc(Role.EMPLOYEE)).thenReturn(staff);

        var summary = service.summary(null);

        assertThat(summary.groupedBy()).isEqualTo("company");
        assertThat(summary.topGroups()).extracting(g -> g.name() + ":" + g.overdueEmployees())
                .containsExactly("Globex:2", "Acme:1");
    }

    @Test
    void organisationAlertsAreReusedWithinTheCacheWindowButAnEmployeesOwnAreNot() {
        ReflectionTestUtils.setField(service, "orgCacheSeconds", 300);
        Course course = Fixtures.course("c", 1, null, 3);
        User emp = employeeIn(acme, null, "Ravi", 30, course);
        TestSecurity.asHr(acme.getId());
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE)).thenReturn(List.of(emp));

        service.alertsForCurrentUser(null);
        service.summary(null);
        service.alertPage(null, 10);

        org.mockito.Mockito.verify(userRepository, org.mockito.Mockito.times(1))
                .findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE);

        TestSecurity.asEmployee(emp.getId(), acme.getId());
        when(userRepository.findById(emp.getId())).thenReturn(Optional.of(emp));
        service.alertsForCurrentUser(null);
        service.alertsForCurrentUser(null);
        org.mockito.Mockito.verify(userRepository, org.mockito.Mockito.times(2)).findById(emp.getId());
    }

    @Test
    void withoutACacheWindowEveryCallWorksTheListOutAgain() {
        Course course = Fixtures.course("c", 1, null, 3);
        User emp = employeeIn(acme, null, "Ravi", 30, course);
        TestSecurity.asHr(acme.getId());
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE)).thenReturn(List.of(emp));

        service.alertsForCurrentUser(null);
        service.alertsForCurrentUser(null);

        org.mockito.Mockito.verify(userRepository, org.mockito.Mockito.times(2))
                .findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.EMPLOYEE);
    }
}
