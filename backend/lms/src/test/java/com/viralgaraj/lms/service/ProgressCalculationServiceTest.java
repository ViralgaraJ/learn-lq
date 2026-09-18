package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import com.viralgaraj.lms.service.ProgressCalculationService.EmployeeSummaryView;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProgressCalculationServiceTest {

    @Mock VideoProgressRepository videoProgressRepository;
    @Mock EmployeeScheduleRepository scheduleRepository;
    @InjectMocks ProgressCalculationService service;

    private final Company acme = Fixtures.company("Acme");
    private final LocalDate TODAY = LocalDate.of(2026, 6, 1);

    @Test
    void programStartDateUsesScheduleWhenPresent() {
        User user = Fixtures.employee(acme, "Alice");
        LocalDate start = LocalDate.of(2026, 1, 15);
        when(scheduleRepository.findById(user.getId()))
                .thenReturn(Optional.of(EmployeeSchedule.builder().userId(user.getId()).programStartDate(start).build()));
        assertThat(service.programStartDate(user)).isEqualTo(start);
    }

    @Test
    void programStartDateFallsBackToJoinedAt() {
        User user = Fixtures.employee(acme, "Alice");
        when(scheduleRepository.findById(user.getId())).thenReturn(Optional.empty());
        assertThat(service.programStartDate(user)).isEqualTo(user.getJoinedAt());
    }

    @Test
    void consecutiveCompletedStopsAtFirstGap() {
        Course c = Fixtures.course("c", 1, TODAY, 3);
        List<Section> sections = c.getSections();
        Set<UUID> done = Set.of(sections.get(0).getId(), sections.get(2).getId()); // gap at index 1
        assertThat(service.consecutiveCompleted(sections, done)).isEqualTo(1);

        Set<UUID> firstTwo = Set.of(sections.get(0).getId(), sections.get(1).getId());
        assertThat(service.consecutiveCompleted(sections, firstTwo)).isEqualTo(2);
    }

    @Test
    void summarizeMarksFullyCompletedCourseAsComplete() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        Set<UUID> ids = course.getSections().stream().map(Section::getId).collect(Collectors.toSet());
        when(videoProgressRepository.findByUser(user)).thenReturn(
                course.getSections().stream().map(s -> Fixtures.completedVideo(user, s, null)).toList());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.overallPercent()).isEqualTo(100);
        assertThat(view.status()).isEqualTo("completed-all");
        assertThat(view.perCourse().get(0).pace()).isEqualTo("complete");
        assertThat(view.totalOverdue()).isZero();
    }

    @Test
    void summarizeFlagsOverdueAsAtRisk() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2); // started long ago, nothing done
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.totalOverdue()).isGreaterThan(0);
        assertThat(view.status()).isEqualTo("at-risk");
        assertThat(view.perCourse().get(0).pace()).isEqualTo("behind");
    }

    @Test
    void summarizeLocksCoursesThatHaveNotStarted() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.plusDays(10), 2); // starts in the future
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.totalOverdue()).isZero();
        assertThat(view.status()).isEqualTo("on-pace");
        assertThat(view.perCourse().get(0).pace()).isEqualTo("locked");
    }

    @Test
    void summarizeWithNoCoursesIsZeroed() {
        User user = Fixtures.employee(acme, "Alice");
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());
        EmployeeSummaryView view = service.summarize(user, List.of(), TODAY);
        assertThat(view.overallPercent()).isZero();
        assertThat(view.status()).isEqualTo("on-pace");
    }
}
