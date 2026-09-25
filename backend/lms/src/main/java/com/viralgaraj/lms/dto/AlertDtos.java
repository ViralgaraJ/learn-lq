package com.viralgaraj.lms.dto;

/** Deadline-driven employee alerts (overdue / about-to-overdue lessons). */
public final class AlertDtos {

    private AlertDtos() {
    }

    /**
     * The most urgent alerts, capped for large companies, with totals for all of them.
     * {@code items} is at most the requested limit; the counts cover every alert.
     */
    public record AlertPage(java.util.List<AlertResponse> items, int total, int overdue, int dueSoon) {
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
            int daysUntilDeadline) {
    }
}
