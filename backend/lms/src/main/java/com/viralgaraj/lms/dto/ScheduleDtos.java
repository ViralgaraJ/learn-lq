package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

/** Employee program-schedule payloads (mirror EmployeeSchedule). */
public final class ScheduleDtos {

    private ScheduleDtos() {
    }

    public record EmployeeScheduleResponse(String employeeId, LocalDate programStartDate) {
    }

    public record SetScheduleRequest(@NotNull LocalDate programStartDate) {
    }
}
