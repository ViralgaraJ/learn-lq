package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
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
            Map<String, Integer> completedByCourseSlug) {
    }

    public record CreateEmployeeRequest(
            @NotBlank String fullName,
            @Email @NotBlank String email,
            @NotBlank String department,
            @NotNull LocalDate joinedAt,
            /** Admin only: the company to place the hire in. HR ignores this (uses their own). */
            UUID companyId) {
    }
}
