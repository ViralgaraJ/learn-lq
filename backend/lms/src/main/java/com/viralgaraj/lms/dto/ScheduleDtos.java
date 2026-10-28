package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.util.Map;

/** Employee program-schedule payloads (mirror EmployeeSchedule). */
public final class ScheduleDtos {

    private ScheduleDtos() {
    }

    /**
     * {@code seriesStarts}: when each series open to the employee started, by slug. A series
     * missing from it waits on the one before it being finished. Left out of list responses.
     * {@code hrSet}: false when HR hasn't set a start and the join date stands in for it.
     */
    public record EmployeeScheduleResponse(String employeeId, LocalDate programStartDate,
                                           Map<String, LocalDate> seriesStarts, boolean hrSet) {
    }

    public record SetScheduleRequest(@NotNull LocalDate programStartDate) {
    }
}
