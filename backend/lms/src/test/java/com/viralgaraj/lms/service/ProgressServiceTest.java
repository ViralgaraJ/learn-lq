package com.viralgaraj.lms.service;

import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.ContentStatus;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.dto.ProgressDtos.SubmitAttemptRequest;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.SectionRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProgressServiceTest {

    @Mock UserRepository userRepository;
    @Mock CourseRepository courseRepository;
    @Mock SectionRepository sectionRepository;
    @Mock QuizRepository quizRepository;
    @Mock QuizAttemptRepository attemptRepository;
    @Mock VideoProgressRepository videoProgressRepository;
    @Mock QuizService quizService;
    @Mock ProgressCalculationService progressCalculationService;
    @Mock CompanyCatalogService companyCatalogService;
    @Mock ObjectMapper objectMapper;
    @InjectMocks ProgressService progressService;

    private final User user = Fixtures.employee(Fixtures.company("Acme"), "Al Ice");

    @BeforeEach
    void setup() {
        CatalogStubs.identity(companyCatalogService);
    }

    private void stubUserAndCourse(Course course) {
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(courseRepository.findBySlug(course.getSlug())).thenReturn(Optional.of(course));
    }

    private void stubEmptyProgress(Course course) {
        lenient().when(videoProgressRepository.findByUserAndSection_Course(user, course)).thenReturn(List.of());
        lenient().when(attemptRepository.findByUserAndQuiz_Course(user, course)).thenReturn(List.of());
    }

    @Test
    void markVideoBlockedWhenLessonLocked() {
        Course course = Fixtures.course("c", 1, null, 3);
        Section s1 = course.getSections().get(0);
        stubUserAndCourse(course);
        when(sectionRepository.findByCourseAndPosition(course, 1)).thenReturn(Optional.of(s1));
        when(progressCalculationService.seriesStart(org.mockito.ArgumentMatchers.eq(user), any())).thenReturn(LocalDate.now().plusDays(10)); // not unlocked

        assertThatThrownBy(() -> progressService.markVideoComplete(user.getId(), "c", 1))
                .isInstanceOf(AccessDeniedException.class);
        verify(videoProgressRepository, never()).save(any());
    }

    @Test
    void markVideoBlockedWhenPreviousLessonNotDone() {
        Course course = Fixtures.course("c", 1, null, 3);
        Section s1 = course.getSections().get(0);
        Section s2 = course.getSections().get(1);
        stubUserAndCourse(course);
        when(sectionRepository.findByCourseAndPosition(course, 2)).thenReturn(Optional.of(s2));
        when(progressCalculationService.seriesStart(org.mockito.ArgumentMatchers.eq(user), any())).thenReturn(LocalDate.now().minusDays(30)); // unlocked
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.empty()); // prev not watched

        assertThatThrownBy(() -> progressService.markVideoComplete(user.getId(), "c", 2))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void markVideoSucceedsForUnlockedFirstLesson() {
        Course course = Fixtures.course("c", 1, null, 3);
        Section s1 = course.getSections().get(0);
        stubUserAndCourse(course);
        stubEmptyProgress(course);
        when(sectionRepository.findByCourseAndPosition(course, 1)).thenReturn(Optional.of(s1));
        when(progressCalculationService.seriesStart(org.mockito.ArgumentMatchers.eq(user), any())).thenReturn(LocalDate.now().minusDays(30));
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.empty());

        var out = progressService.markVideoComplete(user.getId(), "c", 1);
        assertThat(out.courseSlug()).isEqualTo("c");
        verify(videoProgressRepository).save(any());
    }

    @Test
    void submitAttemptRejectsQuizFromAnotherCourse() {
        Course course = Fixtures.course("c", 1, null, 2);
        Course otherCourse = Fixtures.course("other", 2, null, 2);
        Quiz quiz = Fixtures.quiz(otherCourse, otherCourse.getSections().get(0), "Q", 60,
                com.viralgaraj.lms.domain.enums.QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        stubUserAndCourse(course);
        when(quizRepository.findById(quiz.getId())).thenReturn(Optional.of(quiz));

        SubmitAttemptRequest req = new SubmitAttemptRequest(quiz.getId().toString(), null, null, Map.of());
        assertThatThrownBy(() -> progressService.submitAttempt(user.getId(), "c", req))
                .isInstanceOf(BadRequestException.class);
    }

    /** A lesson-1 quiz whose lesson is open to the user, with its video watched or not. */
    private Quiz openLessonQuiz(Course course, boolean videoWatched) {
        Quiz quiz = Fixtures.quiz(course, course.getSections().get(0), "Q", 60,
                com.viralgaraj.lms.domain.enums.QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        stubUserAndCourse(course);
        when(quizRepository.findById(quiz.getId())).thenReturn(Optional.of(quiz));
        when(progressCalculationService.seriesStart(org.mockito.ArgumentMatchers.eq(user), any())).thenReturn(LocalDate.now().minusDays(30));
        when(videoProgressRepository.findByUserAndSection(user, course.getSections().get(0))).thenReturn(Optional.of(
                VideoProgress.builder().user(user).section(course.getSections().get(0))
                        .status(videoWatched ? ContentStatus.COMPLETED : ContentStatus.IN_PROGRESS).build()));
        return quiz;
    }

    @Test
    void submitAttemptGradesAndPersists() {
        Course course = Fixtures.course("c", 1, null, 2);
        Quiz quiz = openLessonQuiz(course, true);
        stubEmptyProgress(course);
        when(attemptRepository.countByUserAndQuiz(user, quiz)).thenReturn(0);
        when(quizService.grade(any(), any())).thenReturn(new QuizService.GradeResult(BigDecimal.valueOf(100), true));

        SubmitAttemptRequest req = new SubmitAttemptRequest(
                quiz.getId().toString(), null, null, Map.of("q", List.of("o")));
        progressService.submitAttempt(user.getId(), "c", req);
        verify(attemptRepository).save(any());
    }

    @Test
    void aClaimedScoreWithoutAnswersIsRefused() {
        Course course = Fixtures.course("c", 1, null, 2);
        Quiz quiz = openLessonQuiz(course, true);

        SubmitAttemptRequest req = new SubmitAttemptRequest(quiz.getId().toString(), BigDecimal.valueOf(100), true, null);
        assertThatThrownBy(() -> progressService.submitAttempt(user.getId(), "c", req))
                .isInstanceOf(BadRequestException.class);
        verify(attemptRepository, never()).save(any());
    }

    @Test
    void theClientsScoreIsIgnoredInFavourOfTheServersGrade() {
        Course course = Fixtures.course("c", 1, null, 2);
        Quiz quiz = openLessonQuiz(course, true);
        stubEmptyProgress(course);
        when(quizService.grade(any(), any())).thenReturn(new QuizService.GradeResult(BigDecimal.ZERO, false));

        progressService.submitAttempt(user.getId(), "c", new SubmitAttemptRequest(
                quiz.getId().toString(), BigDecimal.valueOf(100), true, Map.of("q", List.of("wrong"))));
        verify(attemptRepository).save(org.mockito.ArgumentMatchers.argThat(a -> !a.isPassed() && a.getScorePct().signum() == 0));
    }

    @Test
    void aQuizCannotBeTakenBeforeItsVideoIsWatched() {
        Course course = Fixtures.course("c", 1, null, 2);
        Quiz quiz = openLessonQuiz(course, false);

        assertThatThrownBy(() -> progressService.submitAttempt(user.getId(), "c", new SubmitAttemptRequest(
                quiz.getId().toString(), null, null, Map.of("q", List.of("o")))))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Watch the lesson video");
        verify(attemptRepository, never()).save(any());
    }

    @Test
    void submitAttemptRejectsMalformedQuizId() {
        Course course = Fixtures.course("c", 1, null, 2);
        stubUserAndCourse(course);
        SubmitAttemptRequest req = new SubmitAttemptRequest("not-a-uuid", null, null, Map.of());
        assertThatThrownBy(() -> progressService.submitAttempt(user.getId(), "c", req))
                .isInstanceOf(Exception.class);
    }

    @Test
    void getForUserCourseBuildsProgress() {
        Course course = Fixtures.course("c", 1, null, 2);
        stubUserAndCourse(course);
        stubEmptyProgress(course);
        var out = progressService.getForUserCourse(user.getId(), "c");
        assertThat(out.userId()).isEqualTo(user.getId().toString());
    }

    // Sanity: the malformed-uuid path resolves through requireUser/requireCourse first.
    @Test
    void malformedUuidStillLooksUpUser() {
        UUID randomId = UUID.randomUUID();
        when(userRepository.findById(randomId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> progressService.getForUserCourse(randomId, "c"))
                .isInstanceOf(Exception.class);
    }
}
