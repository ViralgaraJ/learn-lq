package com.viralgaraj.lms.dto;

/** Payloads for admin-managed company ↔ course catalog assignment. */
public final class CompanyCourseDtos {

    private CompanyCourseDtos() {
    }

    /** One course, from one company's point of view: does it have access, and who's using it. */
    public record CourseAssignmentRow(
            String slug,
            String title,
            int phase,
            boolean published,
            boolean assigned,
            int employeesInProgress) {
    }

    /** One company, from one course's point of view — the reverse listing shown on the course page. */
    public record CompanyAssignmentRow(
            String companyId,
            String companyName,
            boolean assigned,
            int employeesInProgress) {
    }
}
