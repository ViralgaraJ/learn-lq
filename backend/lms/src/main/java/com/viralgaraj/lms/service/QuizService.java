package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizOption;
import com.viralgaraj.lms.domain.QuizQuestion;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.enums.QuizQuestionType;
import com.viralgaraj.lms.dto.QuizDtos.OptionInput;
import com.viralgaraj.lms.dto.QuizDtos.QuestionInput;
import com.viralgaraj.lms.dto.QuizDtos.QuizInput;
import com.viralgaraj.lms.dto.QuizDtos.QuizResponse;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.SectionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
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

    @Transactional(readOnly = true)
    public List<QuizResponse> list(boolean includeCorrect) {
        return quizRepository.findAll().stream()
                .map(q -> QuizResponse.from(q, includeCorrect))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<QuizResponse> listForCourse(String courseSlug, boolean includeCorrect) {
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
                .orElseThrow(() -> ResourceNotFoundException.of("Course", input.courseSlug()));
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

    @Transactional
    public void remove(UUID id) {
        Quiz quiz = quizRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Quiz", id));
        quizRepository.delete(quiz);
    }

    private void applyQuestions(Quiz quiz, List<QuestionInput> questions) {
        int qPos = 1;
        for (QuestionInput qi : questions) {
            QuizQuestion question = QuizQuestion.builder()
                    .position(qPos++)
                    .text(qi.text())
                    .type(parseType(qi.type()))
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
