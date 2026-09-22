package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.CompanyCourseDtos.CourseAssignmentRow;
import com.viralgaraj.lms.dto.CompanyDtos.CompanyResponse;
import com.viralgaraj.lms.dto.CompanyDtos.CreateCompanyRequest;
import com.viralgaraj.lms.dto.CompanyDtos.UpdateCompanyRequest;
import com.viralgaraj.lms.service.CompanyCourseService;
import com.viralgaraj.lms.service.CompanyService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Company (tenant) administration — Admin only. */
@RestController
@RequestMapping("/companies")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class CompanyController {

    private final CompanyService companyService;
    private final CompanyCourseService companyCourseService;

    @GetMapping
    public List<CompanyResponse> list() {
        return companyService.list();
    }

    @PostMapping
    public ResponseEntity<CompanyResponse> create(@Valid @RequestBody CreateCompanyRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(companyService.create(req));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        companyService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{id}")
    public CompanyResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateCompanyRequest req) {
        return companyService.update(id, req);
    }

    /** The whole catalog, flagged with whether this company currently has access to each course. */
    @GetMapping("/{id}/courses")
    public List<CourseAssignmentRow> listCourses(@PathVariable UUID id) {
        return companyCourseService.listForCompany(id);
    }

    /** Grants this company access to a course. */
    @PostMapping("/{id}/courses/{slug}")
    public ResponseEntity<Void> assignCourse(@PathVariable UUID id, @PathVariable String slug) {
        companyCourseService.assign(id, slug);
        return ResponseEntity.noContent().build();
    }

    /** Revokes this company's access to a course (its curriculum customization, if any, is kept in case it's re-granted). */
    @DeleteMapping("/{id}/courses/{slug}")
    public ResponseEntity<Void> unassignCourse(@PathVariable UUID id, @PathVariable String slug) {
        companyCourseService.unassign(id, slug);
        return ResponseEntity.noContent().build();
    }
}
