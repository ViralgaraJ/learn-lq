package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizAttempt;
import com.viralgaraj.lms.domain.QuizOption;
import com.viralgaraj.lms.domain.QuizQuestion;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.enums.QuizQuestionType;
import com.viralgaraj.lms.dto.QuizDtos.OptionInput;
import com.viralgaraj.lms.dto.QuizDtos.QuestionInput;
import com.viralgaraj.lms.dto.QuizDtos.QuizInput;
import com.viralgaraj.lms.dto.QuizDtos.QuizResponse;
import com.viralgaraj.lms.repository.CompanyCourseRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.dto.QuizDtos.QuizAdminRow;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.SectionRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class QuizService {

    private final QuizRepository quizRepository;
    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final CompanyCourseRepository companyCourseRepository;

    /**
     * ADMIN (authoring) and unauthenticated callers see every quiz; everyone
     * else only sees quizzes for courses their company has been granted.
     */
    @Transactional(readOnly = true)
    public List<QuizResponse> list(boolean includeCorrect) {
        UUID companyId = SecurityUtils.currentCompanyIdOrNull();
        Set<UUID> visibleCourseIds = companyId == null ? null : companyCourseRepository.findCourseIdsByCompanyId(companyId);
        return quizRepository.findAll().stream()
                .filter(q -> visibleCourseIds == null || visibleCourseIds.contains(q.getCourse().getId()))
                .sorted(Comparator
                        .comparingInt((Quiz q) -> q.getCourse().getPhase())
                        .thenComparingInt(q -> q.getSection().getPosition()))
                .map(q -> QuizResponse.from(q, includeCorrect))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<QuizAdminRow> adminOverview() {
        Map<UUID, Object[]> stats = quizAttemptRepository.attemptStatsPerQuiz().stream()
                .collect(Collectors.toMap(r -> (UUID) r[0], r -> r));
        Map<UUID, Long> passers = quizAttemptRepository.passersPerQuiz().stream()
                .collect(Collectors.toMap(r -> (UUID) r[0], r -> (Long) r[1]));
        return quizRepository.findAll().stream()
                .sorted(java.util.Comparator
                        .comparingInt((Quiz q) -> q.getCourse().getPhase())
                        .thenComparingInt(q -> q.getSection().getPosition()))
                .map(q -> {
                    Object[] s = stats.get(q.getId());
                    return new QuizAdminRow(
                            q.getId().toString(), q.getTitle(),
                            q.getCourse().getSlug(), q.getCourse().getTitle(), q.getCourse().isPublished(),
                            q.getSection().getPosition(), q.getSection().getTitle(),
                            q.getPassingScorePct(), q.getQuestions().size(),
                            s == null ? 0 : ((Long) s[1]).intValue(),
                            s == null ? 0 : ((Long) s[2]).intValue(),
                            passers.getOrDefault(q.getId(), 0L).intValue(),
                            s == null || s[3] == null ? 0 : (int) Math.round(((Number) s[3]).doubleValue()),
                            q.getUpdatedAt());
                })
                .toList();
    }

    /** HR/ADMIN: every quiz visible to one company, with that company's own employees' results. */
    @Transactional(readOnly = true)
    public List<QuizAdminRow> companyOverview(UUID companyId) {
        Set<UUID> visibleCourseIds = companyCourseRepository.findCourseIdsByCompanyId(companyId);
        return quizRepository.findAll().stream()
                .filter(q -> visibleCourseIds.contains(q.getCourse().getId()))
                .sorted(Comparator
                        .comparingInt((Quiz q) -> q.getCourse().getPhase())
                        .thenComparingInt(q -> q.getSection().getPosition()))
                .map(q -> {
                    List<QuizAttempt> attempts = quizAttemptRepository.findByQuiz(q).stream()
                            .filter(a -> a.getUser() != null && a.getUser().getCompany() != null
                                    && companyId.equals(a.getUser().getCompany().getId()))
                            .toList();
                    Map<UUID, List<QuizAttempt>> byUser = attempts.stream()
                            .collect(Collectors.groupingBy(a -> a.getUser().getId()));
                    long passedEmployees = byUser.values().stream().filter(list -> list.stream().anyMatch(QuizAttempt::isPassed)).count();
                    double avgScore = attempts.stream().mapToDouble(a -> a.getScorePct().doubleValue()).average().orElse(0);
                    return new QuizAdminRow(
                            q.getId().toString(), q.getTitle(),
                            q.getCourse().getSlug(), q.getCourse().getTitle(), q.getCourse().isPublished(),
                            q.getSection().getPosition(), q.getSection().getTitle(),
                            q.getPassingScorePct(), q.getQuestions().size(),
                            attempts.size(), byUser.size(), (int) passedEmployees,
                            (int) Math.round(avgScore),
                            q.getUpdatedAt());
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public List<QuizResponse> listForCourse(String courseSlug, boolean includeCorrect) {
        UUID companyId = SecurityUtils.currentCompanyIdOrNull();
        if (companyId != null) {
            Course course = courseRepository.findBySlug(courseSlug).orElse(null);
            if (course == null || !companyCourseRepository.existsByCompany_IdAndCourse_Id(companyId, course.getId())) {
                return List.of();
            }
        }
        return quizRepository.findByCourse_SlugOrderBySection_PositionAsc(courseSlug).stream()
                .map(q -> QuizResponse.from(q, includeCorrect))
                .toList();
    }

    @Transactional(readOnly = true)
    public QuizResponse getForSection(String courseSlug, int sectionId, boolean includeCorrect) {
        return quizRepository.findByCourse_SlugAndSection_Position(courseSlug, sectionId)
                .map(q -> QuizResponse.from(q, includeCorrect))
                .orElse(null);
    }

    @Transactional(readOnly = true)
    public QuizResponse get(UUID id, boolean includeCorrect) {
        return quizRepository.findById(id)
                .map(q -> QuizResponse.from(q, includeCorrect))
                .orElseThrow(() -> ResourceNotFoundException.of("Quiz", id));
    }

    @Transactional
    public QuizResponse create(QuizInput input) {
        Course course = courseRepository.findBySlug(input.courseSlug())
                .orElseThrow(() -> ResourceNotFoundException.of("Series", input.courseSlug()));
        Section section = sectionRepository.findByCourseAndPosition(course, input.sectionId())
                .orElseThrow(() -> ResourceNotFoundException.of(
                        "Section", input.courseSlug() + "#" + input.sectionId()));
        if (quizRepository.existsBySection(section)) {
            throw new ConflictException("A quiz already exists for this lesson");
        }
        Quiz quiz = Quiz.builder()
                .course(course)
                .section(section)
                .title(input.title())
                .passingScorePct(input.passingScorePct())
                .build();
        applyQuestions(quiz, input.questions());
        return QuizResponse.from(quizRepository.save(quiz), true);
    }

    @Transactional
    public QuizResponse update(UUID id, QuizInput input) {
        Quiz quiz = quizRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Quiz", id));
        quiz.setTitle(input.title());
        quiz.setPassingScorePct(input.passingScorePct());
        quiz.getQuestions().clear();
        applyQuestions(quiz, input.questions());
        return QuizResponse.from(quiz, true);
    }

    /** Deletes a quiz along with employees' attempts; attempts must be confirmed with {@code force}. */
    @Transactional
    public void remove(UUID id, boolean force) {
        Quiz quiz = quizRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Quiz", id));
        long attempts = quizAttemptRepository.countByQuiz_Id(id);
        if (attempts > 0 && !force) {
            throw new ConflictException("Employees have made " + attempts + " attempt" + (attempts == 1 ? "" : "s")
                    + " on this quiz. Deleting it removes their results — confirm to continue.");
        }
        quizRepository.delete(quiz);
    }

    @Transactional
    public void remove(UUID id) {
        remove(id, false);
    }

    private void applyQuestions(Quiz quiz, List<QuestionInput> questions) {
        int qPos = 1;
        for (QuestionInput qi : questions) {
            QuizQuestionType type = parseType(qi.type());
            long correct = qi.options().stream().filter(OptionInput::correct).count();
            if (correct == 0) {
                throw new BadRequestException("Question " + qPos + " needs at least one correct option.");
            }
            if (type != QuizQuestionType.multi && correct > 1) {
                throw new BadRequestException("Question " + qPos + " is single-answer, so only one option can be correct.");
            }
            QuizQuestion question = QuizQuestion.builder()
                    .position(qPos++)
                    .text(qi.text())
                    .type(type)
                    .build();
            int oPos = 1;
            for (OptionInput oi : qi.options()) {
                question.addOption(QuizOption.builder()
                        .position(oPos++)
                        .text(oi.text())
                        .correct(oi.correct())
                        .build());
            }
            quiz.addQuestion(question);
        }
    }

    private QuizQuestionType parseType(String type) {
        try {
            return QuizQuestionType.valueOf(type);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid question type: " + type + " (expected single | multi | truefalse)");
        }
    }

    /**
     * Server-side grading: a question is correct when the selected option ids exactly
     * match the stored correct option ids. Score is the percentage of correct questions.
     */
    public GradeResult grade(Quiz quiz, Map<String, List<String>> answers) {
        Map<String, List<String>> safeAnswers = answers == null ? Map.of() : answers;
        int total = quiz.getQuestions().size();
        if (total == 0) {
            return new GradeResult(BigDecimal.ZERO, quiz.getPassingScorePct() == 0);
        }
        int correctCount = 0;
        for (QuizQuestion question : quiz.getQuestions()) {
            Set<String> correctIds = question.getOptions().stream()
                    .filter(QuizOption::isCorrect)
                    .map(o -> o.getId().toString())
                    .collect(Collectors.toSet());
            Set<String> selected = new HashSet<>(safeAnswers.getOrDefault(question.getId().toString(), List.of()));
            if (selected.equals(correctIds)) {
                correctCount++;
            }
        }
        BigDecimal scorePct = BigDecimal.valueOf(correctCount * 100.0 / total).setScale(2, RoundingMode.HALF_UP);
        boolean passed = scorePct.doubleValue() >= quiz.getPassingScorePct();
        return new GradeResult(scorePct, passed);
    }

    public record GradeResult(BigDecimal scorePct, boolean passed) {
    }
}
