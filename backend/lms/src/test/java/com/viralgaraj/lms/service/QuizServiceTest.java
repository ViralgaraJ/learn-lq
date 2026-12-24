package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizOption;
import com.viralgaraj.lms.domain.QuizQuestion;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.QuizQuestionType;
import com.viralgaraj.lms.dto.QuizDtos.OptionInput;
import com.viralgaraj.lms.dto.QuizDtos.QuestionInput;
import com.viralgaraj.lms.dto.QuizDtos.QuizAdminRow;
import com.viralgaraj.lms.dto.QuizDtos.QuizInput;
import com.viralgaraj.lms.dto.QuizDtos.QuizResponse;
import com.viralgaraj.lms.repository.CompanyCourseRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.SectionRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class QuizServiceTest {

    @Mock QuizRepository quizRepository;
    @Mock CourseRepository courseRepository;
    @Mock SectionRepository sectionRepository;
    @Mock com.viralgaraj.lms.repository.QuizAttemptRepository quizAttemptRepository;
    @Mock CompanyCourseRepository companyCourseRepository;
    @InjectMocks QuizService quizService;

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    private Quiz buildQuiz(int passPct, QuizQuestionType type, List<QuizOption> options) {
        Course course = Fixtures.course("c", 1, null, 1);
        return Fixtures.quiz(course, course.getSections().get(0), "Quiz", passPct, type, options);
    }

    private String qId(Quiz q) {
        return q.getQuestions().get(0).getId().toString();
    }

    @Test
    void gradesSingleChoiceCorrect() {
        QuizOption a = Fixtures.option("A", true);
        QuizOption b = Fixtures.option("B", false);
        Quiz quiz = buildQuiz(50, QuizQuestionType.single, List.of(a, b));

        var result = quizService.grade(quiz, Map.of(qId(quiz), List.of(a.getId().toString())));
        assertThat(result.scorePct().intValue()).isEqualTo(100);
        assertThat(result.passed()).isTrue();
    }

    @Test
    void gradesSingleChoiceIncorrect() {
        QuizOption a = Fixtures.option("A", true);
        QuizOption b = Fixtures.option("B", false);
        Quiz quiz = buildQuiz(50, QuizQuestionType.single, List.of(a, b));

        var result = quizService.grade(quiz, Map.of(qId(quiz), List.of(b.getId().toString())));
        assertThat(result.scorePct().intValue()).isEqualTo(0);
        assertThat(result.passed()).isFalse();
    }

    @Test
    void multiSelectRequiresExactMatch() {
        QuizOption a = Fixtures.option("A", true);
        QuizOption b = Fixtures.option("B", true);
        QuizOption c = Fixtures.option("C", false);
        Quiz quiz = buildQuiz(50, QuizQuestionType.multi, List.of(a, b, c));

        // exact set {a,b} → correct
        assertThat(quizService.grade(quiz, Map.of(qId(quiz), List.of(a.getId().toString(), b.getId().toString()))).passed())
                .isTrue();
        // partial {a} → wrong
        assertThat(quizService.grade(quiz, Map.of(qId(quiz), List.of(a.getId().toString()))).passed()).isFalse();
    }

    @Test
    void nullAnswersScoreZero() {
        Quiz quiz = buildQuiz(50, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        assertThat(quizService.grade(quiz, null).scorePct().intValue()).isZero();
    }

    @Test
    void emptyQuizPassesOnlyWhenThresholdIsZero() {
        Quiz zeroThreshold = Quiz.builder().id(UUID.randomUUID()).passingScorePct(0).build();
        Quiz needsScore = Quiz.builder().id(UUID.randomUUID()).passingScorePct(50).build();
        assertThat(quizService.grade(zeroThreshold, Map.of()).passed()).isTrue();
        assertThat(quizService.grade(needsScore, Map.of()).passed()).isFalse();
    }

    @Test
    void createRejectsWhenSectionAlreadyHasQuiz() {
        Course course = Fixtures.course("c", 1, null, 2);
        Section section = course.getSections().get(0);
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(sectionRepository.findByCourseAndPosition(course, 1)).thenReturn(Optional.of(section));
        when(quizRepository.existsBySection(section)).thenReturn(true);

        QuizInput input = new QuizInput("c", 1, "T", 60,
                List.of(new QuestionInput("Q", "single", List.of(new OptionInput("A", true)))));
        assertThatThrownBy(() -> quizService.create(input)).isInstanceOf(ConflictException.class);
    }

    @Test
    void createPersistsQuizWithQuestions() {
        Course course = Fixtures.course("c", 1, null, 2);
        Section section = course.getSections().get(0);
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(sectionRepository.findByCourseAndPosition(course, 1)).thenReturn(Optional.of(section));
        when(quizRepository.existsBySection(section)).thenReturn(false);
        when(quizRepository.save(any())).thenAnswer(inv -> {   // mimic JPA id assignment
            Quiz q = inv.getArgument(0);
            q.setId(UUID.randomUUID());
            q.getQuestions().forEach(qu -> {
                qu.setId(UUID.randomUUID());
                qu.getOptions().forEach(o -> o.setId(UUID.randomUUID()));
            });
            return q;
        });

        QuizInput input = new QuizInput("c", 1, "Kickoff", 60,
                List.of(new QuestionInput("Q1", "single", List.of(new OptionInput("A", true), new OptionInput("B", false)))));
        var out = quizService.create(input);
        assertThat(out.title()).isEqualTo("Kickoff");
        assertThat(out.questions()).hasSize(1);
    }

    @Test
    void createRejectsInvalidQuestionType() {
        Course course = Fixtures.course("c", 1, null, 2);
        Section section = course.getSections().get(0);
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(sectionRepository.findByCourseAndPosition(course, 1)).thenReturn(Optional.of(section));
        when(quizRepository.existsBySection(section)).thenReturn(false);

        QuizInput input = new QuizInput("c", 1, "T", 60,
                List.of(new QuestionInput("Q", "essay", List.of(new OptionInput("A", true)))));
        assertThatThrownBy(() -> quizService.create(input)).isInstanceOf(BadRequestException.class);
    }

    @Test
    void createThrowsWhenCourseMissing() {
        when(courseRepository.findBySlug("nope")).thenReturn(Optional.empty());
        QuizInput input = new QuizInput("nope", 1, "T", 60,
                List.of(new QuestionInput("Q", "single", List.of(new OptionInput("A", true)))));
        assertThatThrownBy(() -> quizService.create(input)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void getThrowsWhenMissing() {
        UUID id = UUID.randomUUID();
        when(quizRepository.findById(id)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> quizService.get(id, true)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void removeDeletesQuiz() {
        Quiz quiz = buildQuiz(60, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findById(quiz.getId())).thenReturn(Optional.of(quiz));
        quizService.remove(quiz.getId());
        org.mockito.Mockito.verify(quizRepository).delete(quiz);
    }

    @Test
    void removeWithAttemptsNeedsConfirmation() {
        Quiz quiz = buildQuiz(60, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findById(quiz.getId())).thenReturn(Optional.of(quiz));
        when(quizAttemptRepository.countByQuiz_Id(quiz.getId())).thenReturn(3L);

        assertThatThrownBy(() -> quizService.remove(quiz.getId(), false))
                .isInstanceOf(com.viralgaraj.lms.common.exception.ConflictException.class);
        org.mockito.Mockito.verify(quizRepository, org.mockito.Mockito.never()).delete(quiz);

        quizService.remove(quiz.getId(), true);
        org.mockito.Mockito.verify(quizRepository).delete(quiz);
    }

    @Test
    void createRejectsQuestionsWithoutOrWithTooManyCorrectOptions() {
        Course course = Fixtures.course("c", 1, java.time.LocalDate.now(), 2);
        Section section = course.getSections().get(0);
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(sectionRepository.findByCourseAndPosition(course, 1)).thenReturn(Optional.of(section));

        QuizInput none = new QuizInput("c", 1, "T", 60, List.of(
                new QuestionInput("Q", "single", List.of(new OptionInput("A", false), new OptionInput("B", false)))));
        assertThatThrownBy(() -> quizService.create(none)).isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);

        QuizInput two = new QuizInput("c", 1, "T", 60, List.of(
                new QuestionInput("Q", "single", List.of(new OptionInput("A", true), new OptionInput("B", true)))));
        assertThatThrownBy(() -> quizService.create(two)).isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
    }

    @Test
    void getForSectionReturnsNullWhenAbsent() {
        when(quizRepository.findByCourse_SlugAndSection_Position("c", 5)).thenReturn(Optional.empty());
        assertThat(quizService.getForSection("c", 5, false)).isNull();
    }

    @Test
    void listReturnsEveryQuizForAdmin() {
        TestSecurity.asAdmin();
        Quiz quiz = buildQuiz(50, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findAll()).thenReturn(List.of(quiz));

        assertThat(quizService.list(true)).hasSize(1);
    }

    @Test
    void listFiltersToCompanyGrantedCoursesForHr() {
        Company acme = Fixtures.company("Acme");
        TestSecurity.asHr(acme.getId());
        Quiz granted = buildQuiz(50, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        Quiz notGranted = buildQuiz(50, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findAll()).thenReturn(List.of(granted, notGranted));
        when(companyCourseRepository.findCourseIdsByCompanyId(acme.getId())).thenReturn(Set.of(granted.getCourse().getId()));

        List<QuizResponse> out = quizService.list(false);
        assertThat(out).extracting(QuizResponse::id).containsExactly(granted.getId().toString());
    }

    @Test
    void listForCourseReturnsEmptyWhenCourseNotGrantedToCompany() {
        Company acme = Fixtures.company("Acme");
        TestSecurity.asHr(acme.getId());
        Course course = Fixtures.course("c", 1, null, 1);
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(companyCourseRepository.existsByCompany_IdAndCourse_Id(acme.getId(), course.getId())).thenReturn(false);

        assertThat(quizService.listForCourse("c", false)).isEmpty();
    }

    @Test
    void listForCourseReturnsQuizzesWhenCourseIsGranted() {
        Company acme = Fixtures.company("Acme");
        TestSecurity.asHr(acme.getId());
        Course course = Fixtures.course("c", 1, null, 1);
        Quiz quiz = Fixtures.quiz(course, course.getSections().get(0), "Q", 50,
                QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(companyCourseRepository.existsByCompany_IdAndCourse_Id(acme.getId(), course.getId())).thenReturn(true);
        when(quizRepository.findByCourse_SlugOrderBySection_PositionAsc("c")).thenReturn(List.of(quiz));

        assertThat(quizService.listForCourse("c", false)).hasSize(1);
    }

    @Test
    void companyOverviewUsesThatCompanysGroupedAttemptStats() {
        Company acme = Fixtures.company("Acme");
        Company beta = Fixtures.company("Beta");
        Course course = Fixtures.course("c", 1, null, 1);
        Quiz quiz = Fixtures.quiz(course, course.getSections().get(0), "Q", 50,
                QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(companyCourseRepository.findCourseIdsByCompanyId(acme.getId())).thenReturn(Set.of(course.getId()));
        when(quizRepository.findAll()).thenReturn(List.of(quiz));
        // The database does the per-company grouping: [quizId, attempts, employees, avg score] and [quizId, passers].
        when(quizAttemptRepository.attemptStatsPerQuizForCompany(acme.getId()))
                .thenReturn(List.<Object[]>of(new Object[]{quiz.getId(), 1L, 1L, 100.0}));
        when(quizAttemptRepository.passersPerQuizForCompany(acme.getId()))
                .thenReturn(List.<Object[]>of(new Object[]{quiz.getId(), 1L}));

        List<QuizAdminRow> out = quizService.companyOverview(acme.getId());
        org.mockito.Mockito.verify(quizAttemptRepository, org.mockito.Mockito.never()).findByQuiz(any());
        assertThat(out).hasSize(1);
        QuizAdminRow row = out.get(0);
        assertThat(row.attempts()).isEqualTo(1);
        assertThat(row.employees()).isEqualTo(1);
        assertThat(row.passedEmployees()).isEqualTo(1);
        assertThat(row.avgScorePct()).isEqualTo(100);
    }

    @Test
    void companyOverviewExcludesQuizzesForCoursesNotGranted() {
        Company acme = Fixtures.company("Acme");
        Course grantedCourse = Fixtures.course("granted", 1, null, 1);
        Course otherCourse = Fixtures.course("other", 2, null, 1);
        Quiz grantedQuiz = Fixtures.quiz(grantedCourse, grantedCourse.getSections().get(0), "G", 50,
                QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        Quiz otherQuiz = Fixtures.quiz(otherCourse, otherCourse.getSections().get(0), "O", 50,
                QuizQuestionType.single, List.of(Fixtures.option("A", true)));

        when(companyCourseRepository.findCourseIdsByCompanyId(acme.getId())).thenReturn(Set.of(grantedCourse.getId()));
        when(quizRepository.findAll()).thenReturn(List.of(grantedQuiz, otherQuiz));

        assertThat(quizService.companyOverview(acme.getId())).extracting(QuizAdminRow::title).containsExactly("G");
    }
}
