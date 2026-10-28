package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.*;
import com.viralgaraj.lms.domain.enums.ContentStatus;
import com.viralgaraj.lms.dto.ProgressDtos.AttemptRecordResponse;
import com.viralgaraj.lms.dto.ProgressDtos.CourseUserProgressResponse;
import com.viralgaraj.lms.dto.ProgressDtos.SubmitAttemptRequest;
import com.viralgaraj.lms.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class ProgressService {

    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository attemptRepository;
    private final VideoProgressRepository videoProgressRepository;
    private final QuizService quizService;
    private final ProgressCalculationService progressCalculationService;
    private final CompanyCatalogService companyCatalogService;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public CourseUserProgressResponse getForUserCourse(UUID userId, String courseSlug) {
        User user = requireUser(userId);
        Course course = requireCourse(courseSlug);
        return buildProgress(user, course);
    }

    @Transactional
    public CourseUserProgressResponse markVideoComplete(UUID userId, String courseSlug, int sectionId) {
        User user = requireUser(userId);
        Course course = requireCourse(courseSlug);
        Section section = sectionRepository.findByCourseAndPosition(course, sectionId)
                .orElseThrow(() -> ResourceNotFoundException.of("Section", courseSlug + "#" + sectionId));

        assertAccessible(user, course, section);

        VideoProgress progress = videoProgressRepository.findByUserAndSection(user, section)
                .orElseGet(() -> VideoProgress.builder().user(user).section(section).build());
        progress.setStatus(ContentStatus.COMPLETED);
        progress.setWatchPercentage(BigDecimal.valueOf(100));
        progress.setCompletedAt(Instant.now());
        videoProgressRepository.save(progress);

        return buildProgress(user, course);
    }

    @Transactional
    public CourseUserProgressResponse submitAttempt(UUID userId, String courseSlug, SubmitAttemptRequest req) {
        User user = requireUser(userId);
        Course course = requireCourse(courseSlug);
        Quiz quiz = quizRepository.findById(parseUuid(req.quizId(), "quizId"))
                .orElseThrow(() -> ResourceNotFoundException.of("Quiz", req.quizId()));
        if (!quiz.getCourse().getId().equals(course.getId())) {
            throw new BadRequestException("Quiz does not belong to series " + courseSlug);
        }

        // The quiz belongs to a lesson the employee can open, whose video they have watched.
        Section section = quiz.getSection();
        assertAccessible(user, course, section);
        boolean videoWatched = videoProgressRepository.findByUserAndSection(user, section)
                .map(VideoProgress::isCompleted).orElse(false);
        if (!videoWatched) {
            throw new BadRequestException("Watch the lesson video before taking its quiz.");
        }
        if (req.answers() == null || req.answers().isEmpty()) {
            throw new BadRequestException("Answer the questions to submit the quiz.");
        }
        // Graded here against the answer key; any score the browser sends is ignored.
        QuizService.GradeResult result = quizService.grade(quiz, req.answers());
        BigDecimal scorePct = result.scorePct();
        boolean passed = result.passed();

        int attemptNumber = attemptRepository.countByUserAndQuiz(user, quiz) + 1;
        attemptRepository.save(QuizAttempt.builder()
                .user(user)
                .quiz(quiz)
                .attemptNumber(attemptNumber)
                .scorePct(scorePct)
                .passed(passed)
                .answers(serialize(req.answers()))
                .completedAt(Instant.now())
                .build());

        return buildProgress(user, course);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private CourseUserProgressResponse buildProgress(User user, Course course) {
        List<Section> sections = course.getSections().stream()
                .sorted(Comparator.comparingInt(Section::getPosition))
                .toList();

        Map<Integer, Boolean> videoCompleted = new LinkedHashMap<>();
        for (VideoProgress vp : videoProgressRepository.findByUserAndSection_Course(user, course)) {
            if (vp.isCompleted()) {
                videoCompleted.put(vp.getSection().getPosition(), true);
            }
        }

        Map<String, Boolean> quizPassed = new LinkedHashMap<>();
        Map<String, List<AttemptRecordResponse>> attempts = new LinkedHashMap<>();
        for (QuizAttempt attempt : attemptRepository.findByUserAndQuiz_Course(user, course)) {
            String quizId = attempt.getQuiz().getId().toString();
            attempts.computeIfAbsent(quizId, k -> new ArrayList<>())
                    .add(new AttemptRecordResponse(quizId, attempt.getScorePct(), attempt.isPassed(),
                            attempt.getCompletedAt() != null ? attempt.getCompletedAt() : attempt.getStartedAt()));
            quizPassed.merge(quizId, attempt.isPassed(), (a, b) -> a || b);
        }

        return new CourseUserProgressResponse(
                user.getId().toString(), course.getSlug(), videoCompleted, quizPassed, attempts);
    }

    /** Sequential gate: a lesson is accessible only if its series is open, drip-unlocked and the previous one (in this company's curriculum order) is "done". */
    private void assertAccessible(User user, Course course, Section section) {
        UUID companyId = user.getCompany() != null ? user.getCompany().getId() : null;
        int idx = companyCatalogService.effectiveIndex(course, section, companyId);
        if (idx < 0) {
            throw ResourceNotFoundException.of("Section", section.getPosition());
        }
        LocalDate today = LocalDate.now();
        LocalDate effStart = progressCalculationService.seriesStart(user, course);
        if (effStart == null) {
            throw new AccessDeniedException("Finish the previous series first.");
        }

        SectionStatus status = DripCalculator.status(effStart, idx,
                course.getVideosPerRelease(), course.getReleaseIntervalDays(), false, today);
        if (status == SectionStatus.LOCKED) {
            throw new AccessDeniedException("This lesson is not unlocked yet.");
        }
        Section prev = companyCatalogService.previousEffective(course, section, companyId);
        if (prev != null && !isLessonDone(user, prev)) {
            throw new AccessDeniedException("Finish the previous lesson first.");
        }
    }

    private boolean isLessonDone(User user, Section section) {
        boolean videoDone = videoProgressRepository.findByUserAndSection(user, section)
                .map(VideoProgress::isCompleted).orElse(false);
        if (!videoDone) {
            return false;
        }
        return quizRepository.findBySection(section)
                .map(quiz -> attemptRepository.findByUserAndQuizOrderByAttemptNumberAsc(user, quiz)
                        .stream().anyMatch(QuizAttempt::isPassed))
                .orElse(true);
    }

    private String serialize(Map<String, List<String>> answers) {
        if (answers == null) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(answers);
        } catch (RuntimeException ex) {
            log.warn("Failed to serialize quiz answers: {}", ex.getMessage());
            return null;
        }
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> ResourceNotFoundException.of("User", userId));
    }

    private Course requireCourse(String slug) {
        return courseRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Series", slug));
    }

    private UUID parseUuid(String value, String field) {
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid " + field + ": " + value);
        }
    }
}
