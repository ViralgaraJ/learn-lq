package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.ScheduleDtos.EmployeeScheduleResponse;
import com.viralgaraj.lms.dto.ScheduleDtos.SetScheduleRequest;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.service.ScheduleService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/schedules")
@RequiredArgsConstructor
public class ScheduleController {

    private final ScheduleService scheduleService;

    @GetMapping
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public List<EmployeeScheduleResponse> list() {
        return scheduleService.list();
    }

    @GetMapping("/{employeeId}")
    public EmployeeScheduleResponse get(@PathVariable UUID employeeId) {
        return scheduleService.getForEmployee(employeeId);
    }

    /** Only HR sets an employee's program start: it's part of their employee record. */
    @PutMapping("/{employeeId}")
    @PreAuthorize("hasRole('HR')")
    public EmployeeScheduleResponse set(@PathVariable UUID employeeId,
                                        @Valid @RequestBody SetScheduleRequest req,
                                        @AuthenticationPrincipal AuthPrincipal principal) {
        return scheduleService.setStartDate(employeeId, req.programStartDate(),
                principal != null ? principal.userId() : null);
    }
}
