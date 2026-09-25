package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.CatalogDtos.CourseAdminRow;
import com.viralgaraj.lms.dto.CatalogDtos.CompanySectionConfigDto;
import com.viralgaraj.lms.dto.CatalogDtos.CompanySectionConfigInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseResponse;
import com.viralgaraj.lms.dto.CompanyCourseDtos.CompanyAssignmentRow;
import com.viralgaraj.lms.service.CompanyCourseService;
import com.viralgaraj.lms.service.CourseService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/courses")
@RequiredArgsConstructor
public class CourseController {

    private final CourseService courseService;
    private final CompanyCourseService companyCourseService;

    @GetMapping
    public List<CourseResponse> list() {
        return courseService.list();
    }

    /** Admin: every course (drafts included) with content and employee stats. */
    @GetMapping("/admin/overview")
    @PreAuthorize("hasRole('ADMIN')")
    public List<CourseAdminRow> adminOverview() {
        return courseService.adminOverview();
    }

    /** Admin: publish or unpublish (draft) a course. */
    @PutMapping("/{slug}/published")
    @PreAuthorize("hasRole('ADMIN')")
    public CourseResponse setPublished(@PathVariable String slug, @RequestParam boolean value) {
        return courseService.setPublished(slug, value);
    }

    /** Admin: delete a course that no employee has started. */
    @DeleteMapping("/{slug}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable String slug) {
        courseService.delete(slug);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{slug}")
    public CourseResponse get(@PathVariable String slug) {
        return courseService.get(slug);
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CourseResponse> create(@Valid @RequestBody CourseInput input) {
        return ResponseEntity.status(HttpStatus.CREATED).body(courseService.create(input));
    }

    @PutMapping("/{slug}")
    @PreAuthorize("hasRole('ADMIN')")
    public CourseResponse update(@PathVariable String slug, @Valid @RequestBody CourseInput input) {
        return courseService.update(slug, input);
    }

    /** Admin: what is attached to each lesson (video, quiz, learners), so the editor can protect it. */
    @GetMapping("/{slug}/lessons/usage")
    @PreAuthorize("hasRole('ADMIN')")
    public java.util.List<com.viralgaraj.lms.dto.CatalogDtos.LessonUsage> lessonUsage(@PathVariable String slug) {
        return courseService.lessonUsage(slug);
    }

    /** Admin: every company, flagged with whether it currently has access to this course. */
    @GetMapping("/{slug}/companies")
    @PreAuthorize("hasRole('ADMIN')")
    public List<CompanyAssignmentRow> listCompanies(@PathVariable String slug) {
        return companyCourseService.listForCourse(slug);
    }

    /** Admin: one company's curriculum for this course (which lessons, what order). */
    @GetMapping("/{slug}/company-config")
    @PreAuthorize("hasRole('ADMIN')")
    public List<CompanySectionConfigDto> getCompanyConfig(@PathVariable String slug, @RequestParam UUID companyId) {
        return courseService.getCompanySectionConfig(slug, companyId);
    }

    @PutMapping("/{slug}/company-config")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> updateCompanyConfig(@PathVariable String slug, @RequestParam UUID companyId,
                                                    @Valid @RequestBody List<CompanySectionConfigInput> input) {
        courseService.updateCompanySectionConfig(slug, companyId, input);
        return ResponseEntity.noContent().build();
    }
}
