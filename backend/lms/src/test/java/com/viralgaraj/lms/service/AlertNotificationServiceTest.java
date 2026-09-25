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
        when(progressCalculationService.programStartDate(me)).thenReturn(LocalDate.now().minusDays(30));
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
}
