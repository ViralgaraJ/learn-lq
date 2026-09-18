package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.enums.CourseLevel;
import com.viralgaraj.lms.dto.CatalogDtos.CourseInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseResponse;
import com.viralgaraj.lms.dto.CatalogDtos.SectionInput;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.PresenterRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class CourseService {

    private final CourseRepository courseRepository;
    private final PresenterRepository presenterRepository;

    @Transactional(readOnly = true)
    public List<CourseResponse> list() {
        return courseRepository.findAllByOrderByPhaseAsc().stream()
                .map(CourseResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public CourseResponse get(String slug) {
        return courseRepository.findBySlug(slug)
                .map(CourseResponse::from)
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
