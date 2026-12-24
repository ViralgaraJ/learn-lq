package com.viralgaraj.lms.dto;

/** Deadline-driven employee alerts (overdue / about-to-overdue lessons). */
public final class AlertDtos {

    private AlertDtos() {
    }

    /**
     * The most urgent alerts, capped for large companies, with totals for all of them.
     * {@code items} is at most the requested limit; the counts cover every alert.
     * {@code overdue} counts overdue lessons (each alert's {@code overdueInSeries}), not alerts.
     */
    public record AlertPage(java.util.List<AlertResponse> items, int total, int overdue, int dueSoon) {
    }

    /**
     * Totals for an HR / admin view, so a large organisation gets a couple of summary
     * notifications a day instead of one per employee and lesson.
     */
    public record AlertSummary(
            /** The day these counts are for. */
            java.time.LocalDate asOf,
            int overdueLessons,
            int overdueEmployees,
            /** Lessons that became overdue today (their deadline was yesterday). */
            int newlyOverdueLessons,
            int dueSoonLessons,
            int dueSoonEmployees,
            /** How many days ahead counts as "due soon". */
            int dueSoonDays,
            /** "department" for HR (one company), "company" for an admin looking at every company. */
            String groupedBy,
            /** The groups with the most employees overdue, most first (at most five). */
            java.util.List<AlertGroup> topGroups) {
    }

    public record AlertGroup(String id, String name, int overdueLessons, int overdueEmployees) {
    }

    public record AlertResponse(
            String id,
            /** "overdue" | "due-soon" */
            String type,
            String title,
            String body,
            String employeeId,
            /** Set only for HR/Admin views (the employee's name); null for the employee's own feed. */
            String employeeName,
            String courseSlug,
            String courseTitle,
            int sectionPosition,
            String sectionTitle,
            /** Days until the deadline; negative means that many days overdue. */
            int daysUntilDeadline,
            /**
             * Lessons of this series that are overdue, this one included (0 for a due-soon alert).
             * The same count analytics uses, so every page shows the same total.
             */
            int overdueInSeries) {
    }
}
