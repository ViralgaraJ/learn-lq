package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Derives per-employee progress + drip status, the shared basis for the employee
 * roster, analytics, and gating. Mirrors summarizeEmployee in src/data/employees.ts.
 */
@Service
@RequiredArgsConstructor
public class ProgressCalculationService {

    private final VideoProgressRepository videoProgressRepository;
    private final EmployeeScheduleRepository scheduleRepository;
    private final CompanyCatalogService companyCatalogService;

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

    @Transactional(readOnly = true)
    public EmployeeSummaryView summarize(User employee, List<Course> courses, LocalDate today) {
        // Org analytics measure progress against each course's own release
        // schedule (the standard curriculum pace) — NOT the per-employee unlock
        // schedule (that governs video access). Matches deriveCourseProgress in
        // src/data/employees.ts so the dashboard and /analytics/* agree.
        Set<UUID> completedSectionIds = videoProgressRepository.findByUser(employee).stream()
                .filter(VideoProgress::isCompleted)
                .map(vp -> vp.getSection().getId())
                .collect(Collectors.toSet());

        List<CourseProgressView> perCourse = new ArrayList<>();
        int completedSum = 0;
        int totalSum = 0;
        int overdueTotal = 0;
        UUID companyId = employee.getCompany() != null ? employee.getCompany().getId() : null;

        for (Course course : courses) {
            List<Section> sections = companyCatalogService.effectiveSections(course, companyId);
            int total = sections.size();
            if (total == 0) {
                continue; // course not part of this employee's company curriculum
            }
            int completed = consecutiveCompleted(sections, completedSectionIds);

            LocalDate effStart = course.getDefaultStartDate();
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
