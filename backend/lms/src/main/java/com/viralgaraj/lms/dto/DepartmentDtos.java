package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.NotBlank;

public final class DepartmentDtos {

    private DepartmentDtos() {
    }

    public record CreateDepartmentRequest(@NotBlank String name) {
    }
}
