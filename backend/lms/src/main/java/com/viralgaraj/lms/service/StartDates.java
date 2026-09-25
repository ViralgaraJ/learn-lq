package com.viralgaraj.lms.service;

import java.time.LocalDate;

/**
 * Sanity limits for a join date / program start date. A start a few months ahead is
 * normal (onboarding someone before their first day), but a year or more ahead, or a
 * date before 2000, is almost always a typo that would silently lock every lesson or
 * mark every lesson overdue.
 */
public final class StartDates {

    static final LocalDate EARLIEST = LocalDate.of(2000, 1, 1);
    static final int MAX_MONTHS_AHEAD = 12;

    private StartDates() {
    }

    /** Why {@code date} isn't a usable start date as of {@code today}, or null when it is. */
    public static String problem(LocalDate date, LocalDate today) {
        if (date.isBefore(EARLIEST)) {
            return "must be in 2000 or later";
        }
        if (date.isAfter(today.plusMonths(MAX_MONTHS_AHEAD))) {
            return "can't be more than " + MAX_MONTHS_AHEAD + " months in the future";
        }
        return null;
    }
}
