package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * Derives per-employee progress + drip status, the shared basis for the employee
 * roster, analytics, and gating. Mirrors summarizeEmployee in src/data/employees.ts.
 *
 * <p>Series open one after another: an employee's first series starts on their program
 * start date, and each later one on the day they finish the series before it (see
 * {@link #seriesStart}). Inside a series, lessons are released on its drip schedule.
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
    private final CourseRepository courseRepository;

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
     * start, when they finished each lesson, each company's curriculum, and the published
     * series in phase order (the order series open in).
     */
    public static final class Batch {
        private final Function<User, LocalDate> programStarts;
        private final Function<User, Map<UUID, Instant>> finishTimes;
        private final BiFunction<Course, UUID, List<Section>> curriculumLoader;
        private final Supplier<List<Course>> catalogLoader;
        /** Series each employee has started (watched any part of a lesson); null means "has finished a lesson". */
        private Function<User, Set<UUID>> startedCourses;
        private final Map<String, List<Section>> curricula = new HashMap<>();
        private List<Course> catalog;

        private Batch(Function<User, LocalDate> programStarts, Function<User, Map<UUID, Instant>> finishTimes,
                      BiFunction<Course, UUID, List<Section>> curriculumLoader, Supplier<List<Course>> catalogLoader) {
            this.programStarts = programStarts;
            this.finishTimes = finishTimes;
            this.curriculumLoader = curriculumLoader;
            this.catalogLoader = catalogLoader;
        }

        /**
         * A batch over already-known data (handy in tests). Without finish times or a
         * catalog every series opens on the program start date.
         */
        public static Batch of(Function<User, LocalDate> programStarts, Function<User, Set<UUID>> completedSections,
                               BiFunction<Course, UUID, List<Section>> curriculumLoader) {
            return new Batch(programStarts,
                    u -> completedSections.apply(u).stream().collect(Collectors.toMap(id -> id, id -> Instant.EPOCH)),
                    curriculumLoader, List::of);
        }

        /** A batch with when each lesson was finished and the series catalog, so later series open in turn. */
        public static Batch withFinishTimes(Function<User, LocalDate> programStarts,
                                            Function<User, Map<UUID, Instant>> finishTimes,
                                            BiFunction<Course, UUID, List<Section>> curriculumLoader,
                                            Supplier<List<Course>> catalogLoader) {
            return new Batch(programStarts, finishTimes, curriculumLoader, catalogLoader);
        }

        /** Adds which series each employee has started, for "in progress" vs "not started" (A3). */
        public Batch withStartedCourses(Function<User, Set<UUID>> started) {
            this.startedCourses = started;
            return this;
        }

        /**
         * Whether the employee has started {@code course}: watched any part of any of its lessons.
         * A batch without that information falls back to having finished a lesson.
         */
        public boolean started(User employee, Course course, int completedLessons) {
            return completedLessons > 0 || (startedCourses != null && startedCourses.apply(employee).contains(course.getId()));
        }

        public LocalDate programStart(User employee) {
            return programStarts.apply(employee);
        }

        public Set<UUID> completedSections(User employee) {
            return finishTimes.apply(employee).keySet();
        }

        /** The course's lessons in this company's order (empty when the company doesn't have it). Loaded once per company. */
        public List<Section> curriculum(Course course, UUID companyId) {
            return curricula.computeIfAbsent(course.getId() + "|" + companyId, k -> curriculumLoader.apply(course, companyId));
        }

        /** When this employee's release schedule for {@code course} starts, or null while the series before it is unfinished. */
        public LocalDate seriesStart(User employee, Course course) {
            if (catalog == null) {
                catalog = catalogLoader.get();
            }
            UUID companyId = employee.getCompany() != null ? employee.getCompany().getId() : null;
            return ProgressCalculationService.seriesStart(course, catalog, programStart(employee),
                    c -> curriculum(c, companyId), finishTimes.apply(employee));
        }

        /** Start date of each series open to this employee, by slug. Series still waiting on the one before are left out. */
        public Map<String, LocalDate> openSeriesStarts(User employee) {
            if (catalog == null) {
                catalog = catalogLoader.get();
            }
            UUID companyId = employee.getCompany() != null ? employee.getCompany().getId() : null;
            Map<String, LocalDate> out = new LinkedHashMap<>();
            for (Course course : catalog) {
                if (curriculum(course, companyId).isEmpty()) {
                    continue;
                }
                LocalDate start = seriesStart(employee, course);
                if (start == null) {
                    break; // every later series waits on this one too
                }
                out.put(course.getSlug(), start);
            }
            return out;
        }
    }

    /**
     * When an employee's release schedule for {@code course} starts. The first series they
     * have (in phase order, skipping series their company doesn't have) starts on their
     * program start date; each later one on the day they finished the one before it, and
     * not at all (null) until they do. A series counts as finished when every lesson in it
     * is (video watched, quiz passed). A course missing from {@code catalog} starts on the
     * program start date.
     */
    static LocalDate seriesStart(Course course, List<Course> catalog, LocalDate programStart,
                                 Function<Course, List<Section>> curriculum, Map<UUID, Instant> finishedAt) {
        LocalDate start = programStart;
        for (Course c : catalog) {
            if (c.getId().equals(course.getId())) {
                return start;
            }
            Instant last = null;
            for (Section s : curriculum.apply(c)) {
                Instant at = finishedAt.get(s.getId());
                if (at == null) {
                    return null; // an earlier series is still unfinished
                }
                if (last == null || at.isAfter(last)) {
                    last = at;
                }
            }
            if (last != null) {
                LocalDate finished = LocalDate.ofInstant(last, ZoneId.systemDefault());
                if (finished.isAfter(start)) {
                    start = finished;
                }
            }
        }
        return programStart;
    }

    /** {@link Batch#seriesStart} for one employee. */
    @Transactional(readOnly = true)
    public LocalDate seriesStart(User employee, Course course) {
        return prefetch(List.of(employee)).seriesStart(employee, course);
    }

    /**
     * Loads everything {@link #summarize(User, List, LocalDate, Batch)} needs for {@code employees}.
     * A lesson counts as finished only when its video is watched and, if it has a quiz, the
     * quiz is passed: the same rule as the lesson gate (ProgressService / VideoService), so
     * HR views never show a lesson as done that the employee is still stuck on. It was
     * finished at the later of the two.
     */
    @Transactional(readOnly = true)
    public Batch prefetch(List<User> employees) {
        List<UUID> ids = employees.stream().map(User::getId).toList();
        Map<UUID, LocalDate> starts = new HashMap<>();
        Map<UUID, Map<UUID, Instant>> watched = new HashMap<>();
        Map<UUID, Map<UUID, Instant>> passed = new HashMap<>();
        Map<UUID, Set<UUID>> startedCourses = new HashMap<>();
        for (int i = 0; i < ids.size(); i += CHUNK) {
            List<UUID> chunk = ids.subList(i, Math.min(ids.size(), i + CHUNK));
            for (EmployeeSchedule s : scheduleRepository.findAllById(chunk)) {
                starts.put(s.getUserId(), s.getProgramStartDate());
            }
            for (Object[] row : videoProgressRepository.findCompletedSectionTimes(chunk)) {
                watched.computeIfAbsent((UUID) row[0], k -> new HashMap<>()).put((UUID) row[1], instantOf(row[2]));
            }
            for (Object[] row : videoProgressRepository.findStartedCourseIds(chunk)) {
                startedCourses.computeIfAbsent((UUID) row[0], k -> new HashSet<>()).add((UUID) row[1]);
            }
            for (Object[] row : quizAttemptRepository.findPassedSectionTimes(chunk)) {
                passed.computeIfAbsent((UUID) row[0], k -> new HashMap<>()).put((UUID) row[1], instantOf(row[2]));
            }
        }
        Set<UUID> quizSections = quizSectionIds();
        Map<UUID, Map<UUID, Instant>> finished = new HashMap<>();
        watched.forEach((userId, videos) ->
                finished.put(userId, finishedLessons(videos, quizSections, passed.getOrDefault(userId, Map.of()))));
        return Batch.withFinishTimes(u -> starts.getOrDefault(u.getId(), u.getJoinedAt()),
                u -> finished.getOrDefault(u.getId(), Map.of()),
                companyCatalogService::effectiveSections,
                () -> Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc()))
                .withStartedCourses(u -> startedCourses.getOrDefault(u.getId(), Set.of()));
    }

    @Transactional(readOnly = true)
    public EmployeeSummaryView summarize(User employee, List<Course> courses, LocalDate today) {
        return summarize(employee, courses, today, prefetch(List.of(employee)));
    }

    private Set<UUID> quizSectionIds() {
        return new HashSet<>(quizRepository.findAllSectionIds());
    }

    /** A missing time (old rows) reads as the start of time: finished, just not dated. */
    private static Instant instantOf(Object value) {
        return value instanceof Instant at ? at : Instant.EPOCH;
    }

    /**
     * Watched lessons minus those whose quiz hasn't been passed yet, each with when it was
     * finished: the later of the video and the quiz pass.
     */
    static Map<UUID, Instant> finishedLessons(Map<UUID, Instant> watched, Set<UUID> quizSections,
                                              Map<UUID, Instant> quizzesPassed) {
        Map<UUID, Instant> finished = new HashMap<>();
        watched.forEach((sectionId, videoAt) -> {
            if (!quizSections.contains(sectionId)) {
                finished.put(sectionId, videoAt);
                return;
            }
            Instant quizAt = quizzesPassed.get(sectionId);
            if (quizAt != null) {
                finished.put(sectionId, quizAt.isAfter(videoAt) ? quizAt : videoAt);
            }
        });
        return finished;
    }

    /** Summaries for many employees, in the same order, using one {@link #prefetch}. */
    @Transactional(readOnly = true)
    public List<EmployeeSummaryView> summarizeAll(List<User> employees, List<Course> courses, LocalDate today) {
        Batch batch = prefetch(employees);
        return employees.stream().map(u -> summarize(u, courses, today, batch)).toList();
    }

    public EmployeeSummaryView summarize(User employee, List<Course> courses, LocalDate today, Batch batch) {
        // Measured against the employee's own release schedule (see seriesStart): the
        // same schedule that unlocks their lessons, drives the overdue notifications and
        // the deadline emails. Matches deriveCourseProgress in src/data/employees.ts so
        // every HR view agrees.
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

            LocalDate effStart = batch.seriesStart(employee, course);
            int overdueCount = overdueLessons(course, total, completed, effStart, today);

            int percent = total == 0 ? 0 : Math.round(completed * 100f / total);
            String pace = derivePace(completed, total, overdueCount, effStart, course, today,
                    batch.started(employee, course, completed));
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

    /**
     * How many of a series' lessons are past their deadline and not yet done: the one
     * definition of "overdue lessons" behind analytics, the roster, the notifications and
     * the employee's own pages. {@code completed} lessons (from the first) count as done;
     * {@code effStart} null means the series isn't open yet, so nothing is overdue.
     */
    public static int overdueLessons(Course course, int total, int completed, LocalDate effStart, LocalDate today) {
        int overdue = 0;
        for (int idx = completed; effStart != null && idx < total; idx++) {
            SectionStatus st = DripCalculator.status(effStart, idx,
                    course.getVideosPerRelease(), course.getReleaseIntervalDays(), false, today);
            if (st == SectionStatus.OVERDUE) {
                overdue++;
            }
        }
        return overdue;
    }

    /**
     * "complete", "locked", "behind", "not-started" or "on-pace". Started (A3) means the employee
     * has watched any part of any lesson in the series: such a series is in progress (on pace, or
     * behind when a lesson is overdue), not "not started", even before a lesson is finished.
     */
    private String derivePace(int completed, int total, int overdueCount, LocalDate effStart, Course course, LocalDate today,
                              boolean started) {
        if (total > 0 && completed == total) {
            return "complete";
        }
        if (effStart == null) {
            return "locked"; // the series before it isn't finished yet
        }
        if (overdueCount > 0) {
            return "behind";
        }
        if (completed == 0 && !started) {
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
