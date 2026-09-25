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
            Map<String, Integer> completedByCourseSlug,
            /** Account status (ACTIVE | PENDING | INACTIVE) — separate from learning-progress pace. */
            String status,
            Instant lastLogin,
            /** True for a self-registered account still waiting on HR/Admin approval. */
            boolean awaitingApproval,
            /** Account creation instant — used to show "requested Xh ago" for access requests. */
            Instant createdAt) {
    }

    public record CreateEmployeeRequest(
            @NotBlank String fullName,
            @Email @NotBlank String email,
            @NotBlank String department,
            @NotNull LocalDate joinedAt,
            /** Admin only: the company to place the hire in. HR ignores this (uses their own). */
            UUID companyId) {
    }

    /** One row's outcome from a CSV bulk import. {@code row} is 1-based, counting the header as row 1. */
    public record BulkImportRowResult(int row, String email, boolean created, String reason) {
    }

    public record BulkImportResponse(int created, int skipped, List<BulkImportRowResult> rows) {
    }
}
