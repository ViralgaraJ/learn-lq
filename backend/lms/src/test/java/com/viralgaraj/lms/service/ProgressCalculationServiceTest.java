package com.viralgaraj.lms.service;

import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.repository.CourseRepository;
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

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProgressCalculationServiceTest {

    @Mock VideoProgressRepository videoProgressRepository;
    @Mock EmployeeScheduleRepository scheduleRepository;
    @Mock CompanyCatalogService companyCatalogService;
    @Mock QuizRepository quizRepository;
    @Mock QuizAttemptRepository quizAttemptRepository;
    @Mock CourseRepository courseRepository;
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
        watched(user, TODAY.minusDays(1), course.getSections().toArray(Section[]::new));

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

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.perCourse().get(0).total()).isEqualTo(2); // not 3 — the raw course size
    }

    @Test
    void summarizeOmitsCourseEntirelyWhenNoSectionsVisibleToCompany() {
        User user = Fixtures.employee(acme, "Alice");
        Course visible = Fixtures.course("visible", 1, TODAY, 2);
        Course hidden = Fixtures.course("hidden", 2, TODAY, 2);
        when(companyCatalogService.effectiveSections(hidden, acme.getId())).thenReturn(List.of());

        EmployeeSummaryView view = service.summarize(user, List.of(visible, hidden), TODAY);
        assertThat(view.perCourse()).extracting(ProgressCalculationService.CourseProgressView::courseSlug)
                .containsExactly("visible");
    }

    private static Instant at(LocalDate day) {
        return day.atTime(10, 0).atZone(ZoneId.systemDefault()).toInstant();
    }

    /** {@code user} finished these lesson videos on {@code day}. */
    private void watched(User user, LocalDate day, Section... lessons) {
        when(videoProgressRepository.findCompletedSectionTimes(List.of(user.getId()))).thenReturn(Arrays.stream(lessons)
                .map(l -> new Object[]{user.getId(), l.getId(), at(day)}).toList());
    }

    private void startsOn(User user, LocalDate programStart) {
        when(scheduleRepository.findAllById(List.of(user.getId())))
                .thenReturn(List.of(EmployeeSchedule.builder().userId(user.getId()).programStartDate(programStart).build()));
    }

    @Test
    void summarizeFlagsOverdueAsAtRisk() {
        User user = Fixtures.employee(acme, "Alice");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        startsOn(user, TODAY.minusDays(30)); // started long ago, nothing done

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

        EmployeeSummaryView view = service.summarize(user, List.of(course), TODAY);
        assertThat(view.totalOverdue()).isZero();
        assertThat(view.status()).isEqualTo("on-pace");
        assertThat(view.perCourse().get(0).pace()).isEqualTo("not-started");
    }

    /**
     * A3: "started" means watched any part of any lesson. Someone partway through lesson 1 is
     * in progress, as the Series page counts them, not "not started".
     */
    @Test
    void anEmployeePartwayThroughTheFirstLessonHasStarted() {
        User watching = Fixtures.employee(acme, "Alice");
        User untouched = Fixtures.employee(acme, "Bob");
        Course course = Fixtures.course("c", 1, TODAY, 4);
        List<UUID> ids = List.of(watching.getId(), untouched.getId());
        when(scheduleRepository.findAllById(ids)).thenReturn(List.of(
                EmployeeSchedule.builder().userId(watching.getId()).programStartDate(TODAY).build(),
                EmployeeSchedule.builder().userId(untouched.getId()).programStartDate(TODAY).build()));
        when(videoProgressRepository.findStartedCourseIds(ids)).thenReturn(List.<Object[]>of(
                new Object[]{watching.getId(), course.getId()}));

        var views = service.summarizeAll(List.of(watching, untouched), List.of(course), TODAY);

        assertThat(views.get(0).perCourse().get(0).completed()).isZero();
        assertThat(views.get(0).perCourse().get(0).pace()).isEqualTo("on-pace");
        assertThat(views.get(1).perCourse().get(0).pace()).isEqualTo("not-started");
    }

    @Test
    void laterSeriesStaysLockedUntilThePreviousOneIsFinished() {
        // Weeks after the program start, but lesson 2 of phase 1 isn't finished: phase 2
        // hasn't opened, so none of it is overdue.
        User user = Fixtures.employee(acme, "Alice");
        Course phase1 = Fixtures.course("c1", 1, TODAY.minusDays(90), 2);
        Course phase2 = Fixtures.course("c2", 2, TODAY.minusDays(90), 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(phase1, phase2));
        startsOn(user, TODAY.minusDays(60));
        watched(user, TODAY.minusDays(50), phase1.getSections().get(0));

        EmployeeSummaryView view = service.summarize(user, List.of(phase1, phase2), TODAY);
        assertThat(view.perCourse().get(1).pace()).isEqualTo("locked");
        assertThat(view.perCourse().get(1).overdueCount()).isZero();
    }

    @Test
    void laterSeriesOpensOnTheDayThePreviousOneWasFinished() {
        User user = Fixtures.employee(acme, "Alice");
        Course phase1 = Fixtures.course("c1", 1, TODAY.minusDays(90), 2);
        Course phase2 = Fixtures.course("c2", 2, TODAY.minusDays(90), 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(phase1, phase2));
        startsOn(user, TODAY.minusDays(60));
        watched(user, TODAY.minusDays(3), phase1.getSections().toArray(Section[]::new));

        ProgressCalculationService.Batch batch = service.prefetch(List.of(user));
        assertThat(batch.seriesStart(user, phase1)).isEqualTo(TODAY.minusDays(60));
        assertThat(batch.seriesStart(user, phase2)).isEqualTo(TODAY.minusDays(3));
        assertThat(batch.openSeriesStarts(user)).containsExactly(
                Map.entry("c1", TODAY.minusDays(60)), Map.entry("c2", TODAY.minusDays(3)));
    }

    @Test
    void seriesTheCompanyDoesNotHaveDoNotHoldBackTheNextOne() {
        User user = Fixtures.employee(acme, "Alice");
        Course hidden = Fixtures.course("c1", 1, TODAY.minusDays(90), 2);
        Course phase2 = Fixtures.course("c2", 2, TODAY.minusDays(90), 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(hidden, phase2));
        when(companyCatalogService.effectiveSections(hidden, acme.getId())).thenReturn(List.of());
        startsOn(user, TODAY.minusDays(5));

        assertThat(service.prefetch(List.of(user)).seriesStart(user, phase2)).isEqualTo(TODAY.minusDays(5));
    }

    @Test
    void anUnfinishedSeriesHoldsBackEveryLaterOne() {
        User user = Fixtures.employee(acme, "Alice");
        Course phase1 = Fixtures.course("c1", 1, TODAY.minusDays(90), 1);
        Course phase2 = Fixtures.course("c2", 2, TODAY.minusDays(90), 1);
        Course phase3 = Fixtures.course("c3", 3, TODAY.minusDays(90), 1);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(phase1, phase2, phase3));
        startsOn(user, TODAY.minusDays(30));
        watched(user, TODAY.minusDays(20), phase1.getSections().get(0));

        ProgressCalculationService.Batch batch = service.prefetch(List.of(user));
        assertThat(batch.seriesStart(user, phase2)).isEqualTo(TODAY.minusDays(20));
        assertThat(batch.seriesStart(user, phase3)).isNull();
        assertThat(batch.openSeriesStarts(user)).containsOnlyKeys("c1", "c2");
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
        watched(user, TODAY.minusDays(1), lesson1);
        when(quizRepository.findAllSectionIds()).thenReturn(List.of(lesson1.getId()));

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
        watched(user, TODAY.minusDays(1), lesson1);
        when(quizRepository.findAllSectionIds()).thenReturn(List.of(lesson1.getId()));
        when(quizAttemptRepository.findPassedSectionTimes(List.of(user.getId())))
                .thenReturn(List.<Object[]>of(new Object[]{user.getId(), lesson1.getId(), at(TODAY.minusDays(1))}));

        assertThat(service.summarize(user, List.of(course), TODAY).perCourse().get(0).completed()).isEqualTo(1);
    }

    @Test
    void prefetchAppliesTheQuizRuleForEveryEmployee() {
        User passedQuiz = Fixtures.employee(acme, "Alice");
        User failedQuiz = Fixtures.employee(acme, "Bob");
        Course course = Fixtures.course("c", 1, TODAY.minusDays(30), 2);
        UUID lesson1 = course.getSections().get(0).getId();
        List<UUID> ids = List.of(passedQuiz.getId(), failedQuiz.getId());
        Instant day = at(TODAY.minusDays(1));
        when(videoProgressRepository.findCompletedSectionTimes(ids)).thenReturn(List.<Object[]>of(
                new Object[]{passedQuiz.getId(), lesson1, day}, new Object[]{failedQuiz.getId(), lesson1, day}));
        when(quizAttemptRepository.findPassedSectionTimes(ids)).thenReturn(List.<Object[]>of(new Object[]{passedQuiz.getId(), lesson1, day}));
        when(quizRepository.findAllSectionIds()).thenReturn(List.of(lesson1));

        ProgressCalculationService.Batch batch = service.prefetch(List.of(passedQuiz, failedQuiz));
        assertThat(batch.completedSections(passedQuiz)).containsExactly(lesson1);
        assertThat(batch.completedSections(failedQuiz)).isEmpty();
    }

    @Test
    void lessonsWithoutAQuizNeedOnlyTheVideo() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        Instant t = Instant.parse("2026-05-01T10:00:00Z");
        Map<UUID, Instant> watched = Map.of(a, t, b, t);
        assertThat(ProgressCalculationService.finishedLessons(watched, Set.of(), Map.of())).containsOnlyKeys(a, b);
        assertThat(ProgressCalculationService.finishedLessons(watched, Set.of(b), Map.of())).containsOnlyKeys(a);
    }

    @Test
    void aLessonWithAQuizIsFinishedWhenTheLaterOfVideoAndQuizHappened() {
        UUID a = UUID.randomUUID();
        Instant video = Instant.parse("2026-05-01T10:00:00Z");
        Instant quiz = Instant.parse("2026-05-03T10:00:00Z");
        assertThat(ProgressCalculationService.finishedLessons(Map.of(a, video), Set.of(a), Map.of(a, quiz)))
                .containsEntry(a, quiz);
    }

    @Test
    void summarizeWithNoCoursesIsZeroed() {
        User user = Fixtures.employee(acme, "Alice");
        EmployeeSummaryView view = service.summarize(user, List.of(), TODAY);
        assertThat(view.overallPercent()).isZero();
        assertThat(view.status()).isEqualTo("on-pace");
    }
}
