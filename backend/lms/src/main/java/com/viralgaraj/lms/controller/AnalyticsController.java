package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.AnalyticsDtos.*;
import com.viralgaraj.lms.service.AnalyticsService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Analytics. HR is scoped to their own company by the token; ADMIN may pass
 * {@code companyId} to narrow to one company, or omit it for all companies.
 */
@RestController
@RequestMapping("/analytics")
@PreAuthorize("hasAnyRole('HR','ADMIN')")
@RequiredArgsConstructor
public class AnalyticsController {

    private final AnalyticsService analyticsService;

    @GetMapping("/org")
    public OrgKpi org(@RequestParam(required = false) UUID companyId,
                      @RequestParam(required = false) String department) {
        return analyticsService.org(companyId, department);
    }

    /** Admin: per-company comparison. */
    @GetMapping("/by-company")
    @PreAuthorize("hasRole('ADMIN')")
    public List<CompanyRow> byCompany() {
        return analyticsService.byCompany();
    }

    @GetMapping("/by-course")
    public List<CourseAvgRow> byCourse(@RequestParam(required = false) UUID companyId,
                                       @RequestParam(required = false) String department) {
        return analyticsService.byCourse(companyId, department);
    }

    @GetMapping("/funnel")
    public List<FunnelRow> funnel(@RequestParam(required = false) UUID companyId,
                                  @RequestParam(required = false) String department) {
        return analyticsService.funnel(companyId, department);
    }

    @GetMapping("/status")
    public List<StatusSlice> status(@RequestParam(required = false) UUID companyId,
                                    @RequestParam(required = false) String department) {
        return analyticsService.statusSplit(companyId, department);
    }

    @GetMapping("/by-department")
    public List<DeptRow> byDepartment(@RequestParam(required = false) UUID companyId,
                                      @RequestParam(required = false) String department) {
        return analyticsService.byDepartment(companyId, department);
    }

    @GetMapping("/distribution")
    public List<BucketRow> distribution(@RequestParam(required = false) UUID companyId,
                                        @RequestParam(required = false) String department) {
        return analyticsService.distribution(companyId, department);
    }

    @GetMapping("/overdue")
    public List<OverdueRow> overdue(@RequestParam(required = false) UUID companyId,
                                    @RequestParam(required = false) String department) {
        return analyticsService.overdueByCourse(companyId, department);
    }

    @GetMapping("/velocity")
    public List<VelocityPoint> velocity(@RequestParam(required = false) UUID companyId,
                                        @RequestParam(required = false) String department,
                                        @RequestParam(defaultValue = "8") int weeks) {
        return analyticsService.velocity(companyId, department, weeks);
    }

    @GetMapping("/quiz-stats")
    public List<QuizStatRow> quizStats(@RequestParam(required = false) UUID companyId,
                                       @RequestParam(required = false) String department) {
        return analyticsService.quizStats(companyId, department);
    }

    @GetMapping("/at-risk")
    public List<AtRiskRow> atRisk(@RequestParam(required = false) UUID companyId,
                                  @RequestParam(required = false) String department,
                                  @RequestParam(defaultValue = "6") int limit) {
        return analyticsService.atRisk(companyId, department, limit);
    }
}
