package com.viralgaraj.lms.service;

import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import com.viralgaraj.lms.service.ProgressCalculationService.EmployeeSummaryView;
import org.junit.jupiter.api.BeforeEach;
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
    @Mock CompanyCatalogService companyCatalogService;
    @Mock QuizRepository quizRepository;
    @Mock QuizAttemptRepository quizAttemptRepository;
    @InjectMocks ProgressCalculationService service;

    private final Company acme = Fixtures.company("Acme");
    private final LocalDate TODAY = LocalDate.of(2026, 6, 1);

    @BeforeEach
    void setup() {
        CatalogStubs.identity(companyCatalogService);
    }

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
    void summarizeUsesCompanysFilteredSectionCountNotRawCourseSize() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 3);
        List<Section> visibleOnly = List.of(course.getSections().get(0), course.getSections().get(2)); // middle one hidden
        when(companyCatalogService.effectiveSections(course, acme.getId())).thenReturn(visibleOnly);
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.perCourse().get(0).total()).isEqualTo(2); // not 3 — the raw course size
    }

    @Test
    void summarizeOmitsCourseEntirelyWhenNoSectionsVisibleToCompany() {
        User user = Fixtures.employee(acme, "Alice");
        Course visible = Fixtures.course("visible", 1, TODAY, 2);
        Course hidden = Fixtures.course("hidden", 2, TODAY, 2);
        when(companyCatalogService.effectiveSections(hidden, acme.getId())).thenReturn(List.of());
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(visible, hidden), TODAY);
        assertThat(view.perCourse()).extracting(ProgressCalculationService.CourseProgressView::courseSlug)
                .containsExactly("visible");
    }

    private void startsOn(User user, LocalDate programStart) {
        when(scheduleRepository.findById(user.getId()))
                .thenReturn(Optional.of(EmployeeSchedule.builder().userId(user.getId()).programStartDate(programStart).build()));
    }

    @Test
    void summarizeFlagsOverdueAsAtRisk() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        startsOn(user, TODAY.minusDays(30)); // started long ago, nothing done
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.totalOverdue()).isGreaterThan(0);
        assertThat(view.status()).isEqualTo("at-risk");
        assertThat(view.perCourse().get(0).pace()).isEqualTo("behind");
    }

    @Test
    void summarizeLocksCoursesThatHaveNotStarted() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        startsOn(user, TODAY.plusDays(10)); // the employee's program starts in the future
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.totalOverdue()).isZero();
        assertThat(view.status()).isEqualTo("on-pace");
        assertThat(view.perCourse().get(0).pace()).isEqualTo("locked");
    }

    @Test
    void summarizeMeasuresAgainstTheEmployeesOwnStartNotTheCourseDefault() {
        // The course's default schedule started months ago, but this employee's program
        // started today: nothing is overdue for them, matching what their lessons,
        // notifications and deadline emails say.
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(90), 4);
        startsOn(user, TODAY);
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.totalOverdue()).isZero();
        assertThat(view.status()).isEqualTo("on-pace");
        assertThat(view.perCourse().get(0).pace()).isEqualTo("not-started");
    }

    @Test
    void laterPhasesStartAWeekPerPhaseAfterTheProgramStart() {
        User user = Fixtures.employee(acme, "Alice");
        Course phase3 = Fixtures.course("c3", 3, TODAY.minusDays(90), 2);
        startsOn(user, TODAY.minusDays(10)); // phase 3 opens 14 days after the start: still locked
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of());

        assertThat(service.summarize(user, List.of(phase3), TODAY).perCourse().get(0).pace()).isEqualTo("locked");
    }

    @Test
    void watchedLessonWithFailedQuizIsNotFinishedAndCanBeOverdue() {
        // Lesson 1 has a quiz: the video is watched but the quiz isn't passed, so the
        // employee is stuck there. HR must see it as unfinished (and overdue), as the
        // employee does, not as done.
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        Section lesson1 = course.getSections().get(0);
        startsOn(user, TODAY.minusDays(30));
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of(Fixtures.completedVideo(user, lesson1, null)));
        when(quizRepository.findAllSectionIds()).thenReturn(List.of(lesson1.getId()));
        when(quizAttemptRepository.findPassedSectionIds(List.of(user.getId()))).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.perCourse().get(0).completed()).isZero();
        assertThat(view.totalOverdue()).isEqualTo(2);
        assertThat(view.status()).isEqualTo("at-risk");
    }

    @Test
    void watchedLessonWithPassedQuizIsFinished() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        Section lesson1 = course.getSections().get(0);
        when(videoProgressRepository.findByUser(user)).thenReturn(List.of(Fixtures.completedVideo(user, lesson1, null)));
        when(quizRepository.findAllSectionIds()).thenReturn(List.of(lesson1.getId()));
        when(quizAttemptRepository.findPassedSectionIds(List.of(user.getId())))
                .thenReturn(List.<Object[]>of(new Object[]{user.getId(), lesson1.getId()}));

        assertThat(service.summarize(user, List.of(course), TODAY).perCourse().get(0).completed()).isEqualTo(1);
    }

    @Test
    void prefetchAppliesTheQuizRuleForEveryEmployee() {
        User passedQuiz = Fixtures.employee(acme, "Alice");
        User failedQuiz = Fixtures.employee(acme, "Bob");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        UUID lesson1 = course.getSections().get(0).getId();
        List<UUID> ids = List.of(passedQuiz.getId(), failedQuiz.getId());
        when(videoProgressRepository.findCompletedSectionIds(ids)).thenReturn(List.<Object[]>of(
                new Object[]{passedQuiz.getId(), lesson1}, new Object[]{failedQuiz.getId(), lesson1}));
        when(quizAttemptRepository.findPassedSectionIds(ids)).thenReturn(List.<Object[]>of(new Object[]{passedQuiz.getId(), lesson1}));
        when(quizRepository.findAllSectionIds()).thenReturn(List.of(lesson1));

        ProgressCalculationService.Batch batch = service.prefetch(List.of(passedQuiz, failedQuiz));
        assertThat(batch.completedSections(passedQuiz)).containsExactly(lesson1);
        assertThat(batch.completedSections(failedQuiz)).isEmpty();
    }

    @Test
    void lessonsWithoutAQuizNeedOnlyTheVideo() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        assertThat(ProgressCalculationService.finishedLessons(Set.of(a, b), Set.of(), Set.of())).containsExactlyInAnyOrder(a, b);
        assertThat(ProgressCalculationService.finishedLessons(Set.of(a, b), Set.of(b), Set.of())).containsExactly(a);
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
