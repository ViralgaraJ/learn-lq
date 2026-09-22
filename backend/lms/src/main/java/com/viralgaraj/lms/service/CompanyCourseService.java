package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.CompanyCourse;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.dto.CompanyCourseDtos.CompanyAssignmentRow;
import com.viralgaraj.lms.dto.CompanyCourseDtos.CourseAssignmentRow;
import com.viralgaraj.lms.repository.CompanyCourseRepository;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.Set;
import java.util.UUID;

/**
 * Admin-managed catalog assignment: which companies can see which courses.
 * The catalog itself stays global and shared (one set of courses, authored
 * once) — this only controls each company's *access* to it. See
 * {@link CompanyCatalogService} for where that access is actually enforced.
 */
@Service
@RequiredArgsConstructor
public class CompanyCourseService {

    private final CompanyCourseRepository companyCourseRepository;
    private final CompanyRepository companyRepository;
    private final CourseRepository courseRepository;
    private final CompanyService companyService;
    private final VideoProgressRepository videoProgressRepository;

    /** Every course in the catalog, flagged with whether this company currently has access. */
    @Transactional(readOnly = true)
    public java.util.List<CourseAssignmentRow> listForCompany(UUID companyId) {
        Company company = companyService.requireById(companyId);
        Set<UUID> assigned = companyCourseRepository.findCourseIdsByCompanyId(company.getId());
        return courseRepository.findAllByOrderByPhaseAsc().stream()
                .map(c -> new CourseAssignmentRow(
                        c.getSlug(), c.getTitle(), c.getPhase(), c.isPublished(),
                        assigned.contains(c.getId()),
                        (int) videoProgressRepository.countEmployeesForCompany(c.getId(), company.getId())))
                .toList();
    }

    /** Every company, flagged with whether it currently has access to this course — the reverse listing. */
    @Transactional(readOnly = true)
    public java.util.List<CompanyAssignmentRow> listForCourse(String courseSlug) {
        Course course = requireCourse(courseSlug);
        return companyRepository.findAll().stream()
                .sorted(Comparator.comparing(Company::getName, String.CASE_INSENSITIVE_ORDER))
                .map(company -> new CompanyAssignmentRow(
                        company.getId().toString(), company.getName(),
                        companyCourseRepository.existsByCompany_IdAndCourse_Id(company.getId(), course.getId()),
                        (int) videoProgressRepository.countEmployeesForCompany(course.getId(), company.getId())))
                .toList();
    }

    @Transactional
    public void assign(UUID companyId, String courseSlug) {
        Company company = companyService.requireById(companyId);
        Course course = requireCourse(courseSlug);
        if (companyCourseRepository.existsByCompany_IdAndCourse_Id(company.getId(), course.getId())) {
            return; // already granted — idempotent
        }
        companyCourseRepository.save(CompanyCourse.builder().company(company).course(course).build());
    }

    @Transactional
    public void unassign(UUID companyId, String courseSlug) {
        Company company = companyService.requireById(companyId);
        Course course = requireCourse(courseSlug);
        companyCourseRepository.deleteByCompany_IdAndCourse_Id(company.getId(), course.getId());
    }

    private Course requireCourse(String slug) {
        return courseRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Course", slug));
    }
}
