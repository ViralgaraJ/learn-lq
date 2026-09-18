package com.viralgaraj.lms.service;

import java.time.LocalDate;

/**
 * Drip-schedule math, ported from the frontend (src/data/courses.ts getSectionTiming
 * and src/data/employees.ts getEmployeeCourseStartDate).
 *
 * <pre>
 *   effectiveStart = programStartDate + (phase - 1) * 7 days
 *   windowIdx      = floor(sectionIndex / videosPerRelease)        // 0-based index
 *   unlockAt       = effectiveStart + windowIdx       * releaseIntervalDays
 *   deadlineAt     = effectiveStart + (windowIdx + 1) * releaseIntervalDays
 * </pre>
 */
public final class DripCalculator {

    private DripCalculator() {
    }

    public static LocalDate effectiveStart(LocalDate programStartDate, int phase) {
        return programStartDate.plusDays((long) (phase - 1) * 7);
    }

    public static LocalDate unlockAt(LocalDate effectiveStart, int sectionIndex, int videosPerRelease, int releaseIntervalDays) {
        int windowIdx = sectionIndex / videosPerRelease;
        return effectiveStart.plusDays((long) windowIdx * releaseIntervalDays);
    }

    public static LocalDate deadlineAt(LocalDate effectiveStart, int sectionIndex, int videosPerRelease, int releaseIntervalDays) {
        int windowIdx = sectionIndex / videosPerRelease;
        return effectiveStart.plusDays((long) (windowIdx + 1) * releaseIntervalDays);
    }

    public static SectionStatus status(LocalDate effectiveStart, int sectionIndex, int videosPerRelease,
                                       int releaseIntervalDays, boolean completed, LocalDate today) {
        LocalDate unlock = unlockAt(effectiveStart, sectionIndex, videosPerRelease, releaseIntervalDays);
        LocalDate deadline = deadlineAt(effectiveStart, sectionIndex, videosPerRelease, releaseIntervalDays);
        if (today.isBefore(unlock)) {
            return SectionStatus.LOCKED;
        }
        if (completed) {
            return SectionStatus.DONE;
        }
        if (!today.isBefore(deadline)) {
            return SectionStatus.OVERDUE;
        }
        return SectionStatus.ACTIVE;
    }
}
