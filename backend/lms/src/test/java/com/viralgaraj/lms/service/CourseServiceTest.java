package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.dto.CatalogDtos.CourseInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseResponse;
import com.viralgaraj.lms.dto.CatalogDtos.ScheduleDto;
import com.viralgaraj.lms.dto.CatalogDtos.SectionInput;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.PresenterRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CourseServiceTest {

    @Mock CourseRepository courseRepository;
    @Mock PresenterRepository presenterRepository;
    @InjectMocks CourseService courseService;

    private CourseInput input(String slug) {
        return new CourseInput(slug, 1, "Title", "sub", "1h", "Foundational",
                List.of(), List.of(new SectionInput(1, "Lesson 1", "10 min")),
                new ScheduleDto(LocalDate.of(2026, 1, 1), 2, 7));
    }

    @Test
    void listMapsAllCourses() {
        when(courseRepository.findAllByOrderByPhaseAsc())
                .thenReturn(List.of(Fixtures.course("c1", 1, LocalDate.now(), 2)));
        assertThat(courseService.list()).singleElement().extracting(CourseResponse::slug).isEqualTo("c1");
    }

    @Test
    void getThrowsWhenMissing() {
        when(courseRepository.findBySlug("ghost")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> courseService.get("ghost")).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void createRejectsDuplicateSlug() {
        when(courseRepository.existsBySlug("c1")).thenReturn(true);
        assertThatThrownBy(() -> courseService.create(input("c1"))).isInstanceOf(ConflictException.class);
    }

    @Test
    void createPersistsGlobalCourseWithSections() {
        when(courseRepository.existsBySlug("c1")).thenReturn(false);
        when(courseRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        CourseResponse out = courseService.create(input("c1"));
        assertThat(out.slug()).isEqualTo("c1");
        assertThat(out.title()).isEqualTo("Title");
        verify(courseRepository).save(any(Course.class));
    }

    @Test
    void updateModifiesExistingCourse() {
        Course existing = Fixtures.course("c1", 1, LocalDate.of(2025, 1, 1), 1);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(existing));
        courseService.update("c1", input("c1"));
        assertThat(existing.getTitle()).isEqualTo("Title");
        verify(courseRepository).saveAndFlush(existing);
    }
}
