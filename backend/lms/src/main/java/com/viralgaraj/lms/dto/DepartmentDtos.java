package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class DepartmentDtos {

    private DepartmentDtos() {
    }

    public record CreateDepartmentRequest(@NotBlank @Size(min = 2, max = 60) String name) {
    }

    public record RenameDepartmentRequest(@NotBlank @Size(min = 2, max = 60) String name) {
    }

    /** One department with its headcount (admin management view). */
    public record DepartmentDetail(
            String id,
            String name,
            String companyId,
            String companyName,
            /** Everyone assigned to it (any role). */
            int members,
            /** Just the employees among them. */
            int employees,
            Instant createdAt) {
    }
}
