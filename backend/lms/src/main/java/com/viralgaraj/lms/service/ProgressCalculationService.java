package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Derives per-employee progress + drip status, the shared basis for the employee
 * roster, analytics, and gating. Mirrors summarizeEmployee in src/data/employees.ts.
 *
 * <p>Views over many employees (the roster, analytics, alerts) go through
 * {@link #prefetch}, which loads what every summary needs in a few queries instead of
 * several per employee: at tens of thousands of employees that is the difference
 * between a second and many minutes.
 */
@Service
@RequiredArgsConstructor
public class ProgressCalculationService {

    /** Largest id list sent in one IN (...) query. */
    private static final int CHUNK = 5_000;

    private final VideoProgressRepository videoProgressRepository;
    private final EmployeeScheduleRepository scheduleRepository;
    private final CompanyCatalogService companyCatalogService;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository quizAttemptRepository;

    /** HR-set program start date, else the employee's joinedAt fallback. */
    @Transactional(readOnly = true)
    public LocalDate programStartDate(User employee) {
        return scheduleRepository.findById(employee.getId())
                .map(EmployeeSchedule::getProgramStartDate)
                .orElse(employee.getJoinedAt());
    }

    /** Count of consecutive completed sections from position 1 (the gating "completedThrough"). */
    public int consecutiveCompleted(List<Section> orderedSections, Set<UUID> completedSectionIds) {
        int completed = 0;
        for (Section s : orderedSections) {
            if (completedSectionIds.contains(s.getId())) {
                completed++;
            } else {
                break;
            }
        }
        return completed;
    }

    /**
     * What progress calculations need about a group of employees: each one's program
     * start, the lessons they have finished, and each company's curriculum.
     */
    public static final class Batch {
        private final Function<User, LocalDate> programStarts;
        private final Function<User, Set<UUID>> completedSections;
        private final BiFunction<Course, UUID, List<Section>> curriculumLoader;
        private final Map<String, List<Section>> curricula = new HashMap<>();

        private Batch(Function<User, LocalDate> programStarts, Function<User, Set<UUID>> completedSections,
                      BiFunction<Course, UUID, List<Section>> curriculumLoader) {
            this.programStarts = programStarts;
            this.completedSections = completedSections;
            this.curriculumLoader = curriculumLoader;
        }

        /** A batch over already-known data (also handy in tests). */
        public static Batch of(Function<User, LocalDate> programStarts, Function<User, Set<UUID>> completedSections,
                               BiFunction<Course, UUID, List<Section>> curriculumLoader) {
            return new Batch(programStarts, completedSections, curriculumLoader);
        }

        public LocalDate programStart(User employee) {
            return programStarts.apply(employee);
        }

        public Set<UUID> completedSections(User employee) {
            return completedSections.apply(employee);
        }

        /** The course's lessons in this company's order (empty when the company doesn't have it). Loaded once per company. */
        public List<Section> curriculum(Course course, UUID companyId) {
            return curricula.computeIfAbsent(course.getId() + "|" + companyId, k -> curriculumLoader.apply(course, companyId));
        }
    }

    /**
     * Loads everything {@link #summarize(User, List, LocalDate, Batch)} needs for {@code employees}.
     * A lesson counts as finished only when its video is watched and, if it has a quiz, the
     * quiz is passed: the same rule as the lesson gate (ProgressService / VideoService), so
     * HR views never show a lesson as done that the employee is still stuck on.
     */
    @Transactional(readOnly = true)
    public Batch prefetch(List<User> employees) {
        List<UUID> ids = employees.stream().map(User::getId).toList();
        Map<UUID, LocalDate> starts = new HashMap<>();
        Map<UUID, Set<UUID>> watched = new HashMap<>();
        Map<UUID, Set<UUID>> passed = new HashMap<>();
        for (int i = 0; i < ids.size(); i += CHUNK) {
            List<UUID> chunk = ids.subList(i, Math.min(ids.size(), i + CHUNK));
            for (EmployeeSchedule s : scheduleRepository.findAllById(chunk)) {
                starts.put(s.getUserId(), s.getProgramStartDate());
            }
            for (Object[] row : videoProgressRepository.findCompletedSectionIds(chunk)) {
                watched.computeIfAbsent((UUID) row[0], k -> new HashSet<>()).add((UUID) row[1]);
            }
            for (Object[] row : quizAttemptRepository.findPassedSectionIds(chunk)) {
                passed.computeIfAbsent((UUID) row[0], k -> new HashSet<>()).add((UUID) row[1]);
            }
        }
        Set<UUID> quizSections = quizSectionIds();
        Map<UUID, Set<UUID>> finished = new HashMap<>();
        watched.forEach((userId, videos) ->
                finished.put(userId, finishedLessons(videos, quizSections, passed.getOrDefault(userId, Set.of()))));
        return Batch.of(u -> starts.getOrDefault(u.getId(), u.getJoinedAt()),
                u -> finished.getOrDefault(u.getId(), Set.of()),
                companyCatalogService::effectiveSections);
    }

    @Transactional(readOnly = true)
    public EmployeeSummaryView summarize(User employee, List<Course> courses, LocalDate today) {
        Set<UUID> watched = videoProgressRepository.findByUser(employee).stream()
                .filter(VideoProgress::isCompleted)
                .map(vp -> vp.getSection().getId())
                .collect(Collectors.toSet());
        Set<UUID> passed = quizAttemptRepository.findPassedSectionIds(List.of(employee.getId())).stream()
                .map(row -> (UUID) row[1])
                .collect(Collectors.toSet());
        Set<UUID> completed = finishedLessons(watched, quizSectionIds(), passed);
        LocalDate start = programStartDate(employee);
        Batch one = Batch.of(u -> start, u -> completed, companyCatalogService::effectiveSections);
        return summarize(employee, courses, today, one);
    }

    private Set<UUID> quizSectionIds() {
        return new HashSet<>(quizRepository.findAllSectionIds());
    }

    /** Watched lessons minus those whose quiz hasn't been passed yet. */
    static Set<UUID> finishedLessons(Set<UUID> watched, Set<UUID> quizSections, Set<UUID> quizzesPassed) {
        if (watched.isEmpty() || quizSections.isEmpty()) {
            return watched;
        }
        Set<UUID> finished = new HashSet<>(watched);
        finished.removeIf(sectionId -> quizSections.contains(sectionId) && !quizzesPassed.contains(sectionId));
        return finished;
    }

    /** Summaries for many employees, in the same order, using one {@link #prefetch}. */
    @Transactional(readOnly = true)
    public List<EmployeeSummaryView> summarizeAll(List<User> employees, List<Course> courses, LocalDate today) {
        Batch batch = prefetch(employees);
        return employees.stream().map(u -> summarize(u, courses, today, batch)).toList();
    }

    public EmployeeSummaryView summarize(User employee, List<Course> courses, LocalDate today, Batch batch) {
        // Measured against the employee's own release schedule (their program start
        // date + the course's phase offset): the same schedule that unlocks their
        // lessons, drives the overdue notifications and the deadline emails. Matches
        // deriveCourseProgress in src/data/employees.ts so every HR view agrees.
        LocalDate programStart = batch.programStart(employee);
        Set<UUID> completedSectionIds = batch.completedSections(employee);

        List<CourseProgressView> perCourse = new ArrayList<>();
        int completedSum = 0;
        int totalSum = 0;
        int overdueTotal = 0;
        UUID companyId = employee.getCompany() != null ? employee.getCompany().getId() : null;

        for (Course course : courses) {
            List<Section> sections = batch.curriculum(course, companyId);
            int total = sections.size();
            if (total == 0) {
                continue; // course not part of this employee's company curriculum
            }
            int completed = consecutiveCompleted(sections, completedSectionIds);

            LocalDate effStart = DripCalculator.effectiveStart(programStart, course.getPhase());
            int overdueCount = 0;
            for (int idx = 0; idx < total; idx++) {
                boolean done = idx < completed;
                SectionStatus st = DripCalculator.status(effStart, idx,
                        course.getVideosPerRelease(), course.getReleaseIntervalDays(), done, today);
                if (st == SectionStatus.OVERDUE && idx >= completed) {
                    overdueCount++;
                }
            }

            int percent = total == 0 ? 0 : Math.round(completed * 100f / total);
            String pace = derivePace(completed, total, overdueCount, effStart, course, today);
            perCourse.add(new CourseProgressView(course.getSlug(), course.getTitle(),
                    "P" + course.getPhase(), completed, total, percent, overdueCount, pace));

            completedSum += completed;
            totalSum += total;
            overdueTotal += overdueCount;
        }

        int overallPercent = totalSum == 0 ? 0 : Math.round(completedSum * 100f / totalSum);
        String status;
        if (!perCourse.isEmpty() && perCourse.stream().allMatch(p -> p.pace().equals("complete"))) {
            status = "completed-all";
        } else if (overdueTotal > 0) {
            status = "at-risk";
        } else {
            status = "on-pace";
        }
        return new EmployeeSummaryView(employee, perCourse, overallPercent, overdueTotal, status);
    }

    private String derivePace(int completed, int total, int overdueCount, LocalDate effStart, Course course, LocalDate today) {
        if (total > 0 && completed == total) {
            return "complete";
        }
        if (overdueCount > 0) {
            return "behind";
        }
        if (completed == 0) {
            SectionStatus first = DripCalculator.status(effStart, 0,
                    course.getVideosPerRelease(), course.getReleaseIntervalDays(), false, today);
            return first == SectionStatus.LOCKED ? "locked" : "not-started";
        }
        return "on-pace";
    }

    /** Per-course progress snapshot for one employee. {@code shortLabel} is e.g. "P1". */
    public record CourseProgressView(
            String courseSlug,
            String courseTitle,
            String shortLabel,
            int completed,
            int total,
            int percent,
            int overdueCount,
            String pace) {
    }

    public record EmployeeSummaryView(
            User employee,
            List<CourseProgressView> perCourse,
            int overallPercent,
            int totalOverdue,
            String status) {
    }
}
