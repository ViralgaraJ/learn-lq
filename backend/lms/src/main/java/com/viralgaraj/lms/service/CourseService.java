package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.CompanyCourseSection;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.enums.CourseLevel;
import com.viralgaraj.lms.dto.CatalogDtos.CompanySectionConfigDto;
import com.viralgaraj.lms.dto.CatalogDtos.CompanySectionConfigInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseResponse;
import com.viralgaraj.lms.dto.CatalogDtos.SectionInput;
import com.viralgaraj.lms.repository.CompanyCourseSectionRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.PresenterRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CourseService {

    private final CourseRepository courseRepository;
    private final PresenterRepository presenterRepository;
    private final CompanyCatalogService companyCatalogService;
    private final CompanyCourseSectionRepository companyCourseSectionRepository;
    private final CompanyService companyService;

    /**
     * ADMIN (authoring) and unauthenticated callers see the raw, shared
     * catalog. Everyone else sees their own company's curriculum: courses
     * with no visible lessons for that company are omitted entirely.
     */
    @Transactional(readOnly = true)
    public List<CourseResponse> list() {
        UUID companyId = SecurityUtils.currentCompanyIdOrNull();
        return courseRepository.findAllByOrderByPhaseAsc().stream()
                .map(c -> toCompanyResponse(c, companyId))
                .filter(Objects::nonNull)
                .toList();
    }

    @Transactional(readOnly = true)
    public CourseResponse get(String slug) {
        Course course = courseRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Course", slug));
        UUID companyId = SecurityUtils.currentCompanyIdOrNull();
        CourseResponse response = toCompanyResponse(course, companyId);
        if (response == null) {
            // Hidden from this company entirely — behave as if it doesn't exist.
            throw ResourceNotFoundException.of("Course", slug);
        }
        return response;
    }

    private CourseResponse toCompanyResponse(Course course, UUID companyId) {
        List<Section> sections = companyCatalogService.effectiveSections(course, companyId);
        if (companyId != null && sections.isEmpty()) {
            return null; // no lessons visible to this company — course doesn't exist for them
        }
        return CourseResponse.from(course, sections);
    }

    /** Admin: one company's inclusion/order for every lesson of a course (defaults shown when no override exists). */
    @Transactional(readOnly = true)
    public List<CompanySectionConfigDto> getCompanySectionConfig(String slug, UUID companyId) {
        Course course = requireBySlug(slug);
        Map<Integer, CompanyCourseSection> byPosition = companyCourseSectionRepository
                .findByCompany_IdAndCourse_Id(companyId, course.getId()).stream()
                .collect(Collectors.toMap(CompanyCourseSection::getSectionPosition, o -> o));
        return course.getSections().stream()
                .sorted(Comparator.comparingInt(Section::getPosition))
                .map(s -> {
                    CompanyCourseSection o = byPosition.get(s.getPosition());
                    return new CompanySectionConfigDto(s.getPosition(), s.getTitle(),
                            o == null || o.isEnabled(), o != null ? o.getDisplayPosition() : null);
                })
                .toList();
    }

    /** Admin: replace one company's curriculum overrides for a course. */
    @Transactional
    public void updateCompanySectionConfig(String slug, UUID companyId, List<CompanySectionConfigInput> input) {
        Course course = requireBySlug(slug);
        var company = companyService.requireById(companyId);
        Set<Integer> validPositions = course.getSections().stream().map(Section::getPosition).collect(Collectors.toSet());
        for (CompanySectionConfigInput i : input) {
            if (!validPositions.contains(i.position())) {
                throw new BadRequestException("Course " + slug + " has no lesson at position " + i.position());
            }
        }
        companyCourseSectionRepository.deleteByCompany_IdAndCourse_Id(companyId, course.getId());
        List<CompanyCourseSection> rows = input.stream()
                .map(i -> CompanyCourseSection.builder()
                        .company(company)
                        .course(course)
                        .sectionPosition(i.position())
                        .enabled(i.enabled())
                        .displayPosition(i.displayPosition())
                        .build())
                .toList();
        companyCourseSectionRepository.saveAll(rows);
    }

    private Course requireBySlug(String slug) {
        return courseRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Course", slug));
    }

    @Transactional
    public CourseResponse create(CourseInput input) {
        if (courseRepository.existsBySlug(input.slug())) {
            throw new ConflictException("Course already exists: " + input.slug());
        }
        Course course = Course.builder()
                .slug(input.slug())
                .phase(input.phase())
                .title(input.title())
                .subtitle(input.subtitle())
                .totalDuration(input.totalDuration())
                .level(parseLevel(input.level()))
                .defaultStartDate(input.schedule().startDate())
                .videosPerRelease(input.schedule().videosPerRelease())
                .releaseIntervalDays(input.schedule().releaseIntervalDays())
                .build();
        applyPresenters(course, input.presenterIds());
        applySections(course, input.sections());
        return CourseResponse.from(courseRepository.save(course));
    }

    @Transactional
    public CourseResponse update(String slug, CourseInput input) {
        Course course = courseRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Course", slug));
        course.setPhase(input.phase());
        course.setTitle(input.title());
        course.setSubtitle(input.subtitle());
        course.setTotalDuration(input.totalDuration());
        course.setLevel(parseLevel(input.level()));
        course.setDefaultStartDate(input.schedule().startDate());
        course.setVideosPerRelease(input.schedule().videosPerRelease());
        course.setReleaseIntervalDays(input.schedule().releaseIntervalDays());
        course.getPresenters().clear();
        applyPresenters(course, input.presenterIds());
        // Rebuild sections from the input so admin edits (incl. youtubeId) persist.
        // Flush the orphan removals BEFORE re-inserting, otherwise the new rows
        // collide with the old ones on the (course_id, position) unique constraint.
        course.getSections().clear();
        courseRepository.saveAndFlush(course);
        applySections(course, input.sections());
        return CourseResponse.from(course);
    }

    private void applyPresenters(Course course, List<String> presenterIds) {
        if (presenterIds == null) {
            return;
        }
        Set<Presenter> presenters = new LinkedHashSet<>();
        for (String presenterSlug : presenterIds) {
            presenterRepository.findBySlug(presenterSlug).ifPresent(presenters::add);
        }
        course.getPresenters().addAll(presenters);
    }

    private void applySections(Course course, List<SectionInput> sections) {
        if (sections == null) {
            return;
        }
        for (SectionInput s : sections) {
            course.addSection(Section.builder()
                    .position(s.id())
                    .title(s.title())
                    .durationLabel(s.duration())
                    .build());
        }
    }

    private CourseLevel parseLevel(String level) {
        try {
            return CourseLevel.valueOf(level);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid level: " + level + " (expected Foundational | Intermediate | Advanced)");
        }
    }
}
