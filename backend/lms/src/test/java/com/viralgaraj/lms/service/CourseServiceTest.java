package com.viralgaraj.lms.service;

import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.dto.CatalogDtos.CompanySectionConfigDto;
import com.viralgaraj.lms.dto.CatalogDtos.CompanySectionConfigInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseInput;
import com.viralgaraj.lms.dto.CatalogDtos.CourseResponse;
import com.viralgaraj.lms.dto.CatalogDtos.ScheduleDto;
import com.viralgaraj.lms.dto.CatalogDtos.SectionInput;
import com.viralgaraj.lms.repository.CompanyCourseSectionRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.PresenterRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CourseServiceTest {

    @Mock CourseRepository courseRepository;
    @Mock PresenterRepository presenterRepository;
    @Mock CompanyCatalogService companyCatalogService;
    @Mock CompanyCourseSectionRepository companyCourseSectionRepository;
    @Mock CompanyService companyService;
    @Mock com.viralgaraj.lms.repository.VideoAssetRepository videoAssetRepository;
    @Mock com.viralgaraj.lms.repository.QuizRepository quizRepository;
    @Mock com.viralgaraj.lms.repository.VideoProgressRepository videoProgressRepository;
    @Mock com.viralgaraj.lms.repository.QuizAttemptRepository quizAttemptRepository;
    @InjectMocks CourseService courseService;

    @BeforeEach
    void setup() {
        CatalogStubs.identity(companyCatalogService);
    }

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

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
    void updateKeepsExistingLessonRowsSoVideosQuizzesAndProgressSurvive() {
        Course existing = Fixtures.course("c1", 1, LocalDate.of(2025, 1, 1), 2);
        com.viralgaraj.lms.domain.Section first = existing.getSections().get(0);
        com.viralgaraj.lms.domain.Section second = existing.getSections().get(1);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(existing));

        courseService.update("c1", new CourseInput("c1", 1, "Title", "sub", "1h", "Foundational", List.of(),
                List.of(new SectionInput(1, "Renamed", "5 min"), new SectionInput(2, "Also", "6 min"), new SectionInput(3, "New", "7 min")),
                new ScheduleDto(LocalDate.of(2026, 1, 1), 2, 7)));

        assertThat(existing.getSections()).hasSize(3);
        assertThat(existing.getSections()).contains(first, second); // same instances, not re-created
        assertThat(first.getTitle()).isEqualTo("Renamed");
    }

    @Test
    void updateRefusesToDropALessonThatHasContentAttached() {
        Course existing = Fixtures.course("c1", 1, LocalDate.of(2025, 1, 1), 2);
        com.viralgaraj.lms.domain.Section second = existing.getSections().get(1);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(existing));
        when(quizRepository.existsBySection(second)).thenReturn(true);

        assertThatThrownBy(() -> courseService.update("c1", new CourseInput("c1", 1, "Title", "sub", "1h", "Foundational",
                List.of(), List.of(new SectionInput(1, "Only", "5 min")), new ScheduleDto(LocalDate.of(2026, 1, 1), 2, 7))))
                .isInstanceOf(ConflictException.class);
        assertThat(existing.getSections()).hasSize(2);
    }

    @Test
    void draftCoursesAreHiddenFromEmployeesButVisibleToAdmins() {
        Course draft = Fixtures.course("draft", 1, LocalDate.now(), 2);
        draft.setPublished(false);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(draft));
        when(courseRepository.findBySlug("draft")).thenReturn(Optional.of(draft));

        TestSecurity.asEmployee(java.util.UUID.randomUUID(), java.util.UUID.randomUUID());
        assertThat(courseService.list()).isEmpty();
        assertThatThrownBy(() -> courseService.get("draft")).isInstanceOf(ResourceNotFoundException.class);

        TestSecurity.asAdmin();
        assertThat(courseService.list()).hasSize(1);
        assertThat(courseService.get("draft").slug()).isEqualTo("draft");
    }

    @Test
    void setPublishedTogglesTheFlag() {
        Course c = Fixtures.course("c1", 1, LocalDate.now(), 1);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(c));
        courseService.setPublished("c1", false);
        assertThat(c.isPublished()).isFalse();
    }

    @Test
    void deleteRefusesWhenEmployeesHaveProgress() {
        Course c = Fixtures.course("c1", 1, LocalDate.now(), 1);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(c));
        when(videoProgressRepository.existsBySection_Course_Id(c.getId())).thenReturn(true);
        assertThatThrownBy(() -> courseService.delete("c1")).isInstanceOf(ConflictException.class);
        verify(courseRepository, org.mockito.Mockito.never()).delete(any());
    }

    @Test
    void deleteRemovesAnUntouchedCourse() {
        Course c = Fixtures.course("c1", 1, LocalDate.now(), 1);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(c));
        courseService.delete("c1");
        verify(courseRepository).delete(c);
    }

    @Test
    void createRejectsUsedPhaseAndBadSlug() {
        when(courseRepository.existsBySlug("c2")).thenReturn(false);
        when(courseRepository.existsByPhase(1)).thenReturn(true);
        assertThatThrownBy(() -> courseService.create(input("c2"))).isInstanceOf(ConflictException.class);
        assertThatThrownBy(() -> courseService.create(input("Bad Slug!"))).isInstanceOf(BadRequestException.class);
    }

    @Test
    void updateRejectsPhaseOwnedByAnotherCourse() {
        Course existing = Fixtures.course("c1", 2, LocalDate.of(2025, 1, 1), 1);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(existing));
        when(courseRepository.existsByPhaseAndSlugNot(1, "c1")).thenReturn(true);
        assertThatThrownBy(() -> courseService.update("c1", input("c1"))).isInstanceOf(ConflictException.class);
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

    @Test
    void adminSeesRawCatalogIgnoringCompanyOverrides() {
        TestSecurity.asAdmin();
        Course course = Fixtures.course("c1", 1, LocalDate.now(), 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(course));
        // Even if this mock were told to hide everything, admin bypasses it —
        // SecurityUtils.currentCompanyIdOrNull() returns null for ADMIN, so
        // CourseService never even calls effectiveSections with a company id.
        assertThat(courseService.list()).hasSize(1);
    }

    @Test
    void listOmitsCoursesWithNoVisibleLessonsForCallersCompany() {
        Company acme = Fixtures.company("Acme");
        TestSecurity.asHr(acme.getId());
        Course visible = Fixtures.course("visible", 1, LocalDate.now(), 2);
        Course hidden = Fixtures.course("hidden", 2, LocalDate.now(), 2);
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(visible, hidden));
        lenient().when(companyCatalogService.effectiveSections(hidden, acme.getId())).thenReturn(List.of());

        assertThat(courseService.list()).extracting(CourseResponse::slug).containsExactly("visible");
    }

    @Test
    void getThrowsNotFoundWhenCourseHiddenForCallersCompany() {
        Company acme = Fixtures.company("Acme");
        TestSecurity.asHr(acme.getId());
        Course hidden = Fixtures.course("hidden", 1, LocalDate.now(), 2);
        when(courseRepository.findBySlug("hidden")).thenReturn(Optional.of(hidden));
        lenient().when(companyCatalogService.effectiveSections(hidden, acme.getId())).thenReturn(List.of());

        assertThatThrownBy(() -> courseService.get("hidden")).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void getCompanySectionConfigDefaultsToEnabledWithNoDisplayOverride() {
        Company acme = Fixtures.company("Acme");
        Course course = Fixtures.course("c1", 1, LocalDate.now(), 2);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(course));
        when(companyCourseSectionRepository.findByCompany_IdAndCourse_Id(acme.getId(), course.getId()))
                .thenReturn(List.of());

        List<CompanySectionConfigDto> config = courseService.getCompanySectionConfig("c1", acme.getId());
        assertThat(config).hasSize(2);
        assertThat(config).allMatch(CompanySectionConfigDto::enabled);
        assertThat(config).allMatch(c -> c.displayPosition() == null);
    }

    @Test
    void updateCompanySectionConfigRejectsUnknownPosition() {
        Company acme = Fixtures.company("Acme");
        Course course = Fixtures.course("c1", 1, LocalDate.now(), 2);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(course));

        assertThatThrownBy(() -> courseService.updateCompanySectionConfig("c1", acme.getId(),
                List.of(new CompanySectionConfigInput(99, true, null))))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void updateCompanySectionConfigReplacesExistingOverrides() {
        Company acme = Fixtures.company("Acme");
        Course course = Fixtures.course("c1", 1, LocalDate.now(), 2);
        when(courseRepository.findBySlug("c1")).thenReturn(Optional.of(course));
        when(companyService.requireById(acme.getId())).thenReturn(acme);

        courseService.updateCompanySectionConfig("c1", acme.getId(),
                List.of(new CompanySectionConfigInput(1, false, null)));

        verify(companyCourseSectionRepository).deleteByCompany_IdAndCourse_Id(acme.getId(), course.getId());
        verify(companyCourseSectionRepository).saveAll(any());
    }
}
