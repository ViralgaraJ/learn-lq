package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Employee roster payloads (mirror EmployeeRecord in src/data/employees.ts). */
public final class EmployeeDtos {

    private EmployeeDtos() {
    }

    public record EmployeeResponse(
            String id,
            String fullName,
            String email,
            String department,
            String companyId,
            String companyName,
            LocalDate joinedAt,
            /** HR-set start of the employee's release schedule (falls back to joinedAt). */
            LocalDate programStartDate,
            /** When each series open to the employee started, by slug; a missing series waits on the one before it. */
            Map<String, LocalDate> seriesStarts,
            Map<String, Integer> completedByCourseSlug,
            /** Overall standing, computed on the server so large rosters need no work in the browser. */
            ProgressSummary summary,
            /** Account status (ACTIVE | PENDING | INACTIVE) — separate from learning-progress pace. */
            String status,
            Instant lastLogin,
            /** True for a self-registered account still waiting on HR/Admin approval. */
            boolean awaitingApproval,
            /** Account creation instant — used to show "requested Xh ago" for access requests. */
            Instant createdAt,
            /** Profile photo path (served by /profile-photos/{id}), or null for initials. */
            String avatarUrl) {
    }

    /** {@code status}: on-pace | at-risk | completed-all. */
    /**
     * One page of the roster. {@code counts} (tab badges), {@code atRisk} and {@code departments}
     * describe the caller's whole roster, not just the filtered view.
     */
    public record EmployeePage(List<EmployeeResponse> items, int page, int size, long total,
                               Map<String, Long> counts, long atRisk, List<String> departments) {
    }

    public record ProgressSummary(int overallPercent, int totalOverdue, String status) {
    }

    public record CreateEmployeeRequest(
            @NotBlank String fullName,
            @Email @NotBlank String email,
            @NotBlank String department,
            /** When the person joined the company: an HR record, not the learning schedule. */
            @NotNull LocalDate joinedAt,
            /** Admin only: the company to place the hire in. HR ignores this (uses their own). */
            UUID companyId,
            /**
             * HR only: when the employee's first series opens. Defaults to today; only HR may
             * set it, here or later on the employee's schedule.
             */
            LocalDate programStartDate) {

        public CreateEmployeeRequest(String fullName, String email, String department, LocalDate joinedAt, UUID companyId) {
            this(fullName, email, department, joinedAt, companyId, null);
        }
    }

    /**
     * HR/Admin edit of an employee. Only the fields that are sent change. The email is
     * left out on purpose: it's the sign-in identity, changed by the employee themselves
     * (with a confirmation email) or by an admin.
     */
    public record UpdateEmployeeRequest(
            @jakarta.validation.constraints.Size(min = 2, max = 100) String fullName,
            @jakarta.validation.constraints.Size(min = 1, max = 100) String department,
            /** HR only: when the person joined the company. Doesn't move their learning schedule. */
            LocalDate joinedAt) {

        public UpdateEmployeeRequest(String fullName, String department) {
            this(fullName, department, null);
        }
    }

    /** One row's outcome from a CSV bulk import. {@code row} is 1-based, counting the header as row 1. */
    public record BulkImportRowResult(int row, String email, boolean created, String reason) {
    }

    public record BulkImportResponse(int created, int skipped, List<BulkImportRowResult> rows) {
    }
}
