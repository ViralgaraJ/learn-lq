package com.viralgaraj.lms;

import com.viralgaraj.lms.service.DripCalculator;
import com.viralgaraj.lms.service.SectionStatus;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Pure unit tests for the drip-schedule math (no Spring context / DB required).
 * A full-context @SpringBootTest is intentionally omitted because it needs a
 * running PostgreSQL; integration tests should use Testcontainers.
 */
class DripCalculatorTests {

    private static final LocalDate START = LocalDate.of(2026, 3, 1);

    @Test
    void effectiveStartShiftsBySevenDaysPerPhase() {
        assertEquals(START, DripCalculator.effectiveStart(START, 1));
        assertEquals(START.plusDays(7), DripCalculator.effectiveStart(START, 2));
        assertEquals(START.plusDays(21), DripCalculator.effectiveStart(START, 4));
    }

    @Test
    void windowsUnlockAndDeadlineByReleaseInterval() {
        // videosPerRelease=2, interval=7: lessons 0,1 unlock at start; 2,3 a week later.
        assertEquals(START, DripCalculator.unlockAt(START, 0, 2, 7));
        assertEquals(START, DripCalculator.unlockAt(START, 1, 2, 7));
        assertEquals(START.plusDays(7), DripCalculator.unlockAt(START, 2, 2, 7));
        assertEquals(START.plusDays(7), DripCalculator.deadlineAt(START, 0, 2, 7));
    }

    @Test
    void statusReflectsLockUnlockAndOverdue() {
        // Before unlock → LOCKED.
        assertEquals(SectionStatus.LOCKED,
                DripCalculator.status(START, 0, 2, 7, false, START.minusDays(1)));
        // Unlocked, not yet due → ACTIVE.
        assertEquals(SectionStatus.ACTIVE,
                DripCalculator.status(START, 0, 2, 7, false, START.plusDays(1)));
        // Past deadline, not completed → OVERDUE.
        assertEquals(SectionStatus.OVERDUE,
                DripCalculator.status(START, 0, 2, 7, false, START.plusDays(8)));
        // Completed → DONE regardless of date.
        assertEquals(SectionStatus.DONE,
                DripCalculator.status(START, 0, 2, 7, true, START.plusDays(30)));
    }
}
