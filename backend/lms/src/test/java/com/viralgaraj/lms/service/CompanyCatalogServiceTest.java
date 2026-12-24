package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.CompanyCourseSection;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.repository.CompanyCourseRepository;
import com.viralgaraj.lms.repository.CompanyCourseSectionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CompanyCatalogServiceTest {

    @Mock CompanyCourseRepository companyCourseRepository;
    @Mock CompanyCourseSectionRepository overrideRepository;
    @InjectMocks CompanyCatalogService service;

    private final UUID companyId = UUID.randomUUID();

    @BeforeEach
    void setup() {
        // Every test here is about section-level filtering *within* an already-granted
        // course; company/course assignment itself is covered by its own tests.
        lenient().when(companyCourseRepository.existsByCompany_IdAndCourse_Id(any(), any())).thenReturn(true);
    }

    private CompanyCourseSection override(int position, boolean enabled, Integer displayPosition) {
        return CompanyCourseSection.builder()
                .sectionPosition(position).enabled(enabled).displayPosition(displayPosition).build();
    }

    @Test
    void nullCompanyReturnsRawSectionsUnfiltered() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        List<Section> result = service.effectiveSections(course, null);
        assertThat(result).containsExactlyElementsOf(course.getSections());
    }

    @Test
    void courseNotGrantedToCompanyIsInvisibleRegardlessOfSectionOverrides() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        when(companyCourseRepository.existsByCompany_IdAndCourse_Id(companyId, course.getId())).thenReturn(false);

        assertThat(service.effectiveSections(course, companyId)).isEmpty();
        assertThat(service.isVisible(course, companyId)).isFalse();
    }

    @Test
    void noOverridesReturnsRawSectionsUnfiltered() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId())).thenReturn(List.of());
        assertThat(service.effectiveSections(course, companyId)).containsExactlyElementsOf(course.getSections());
    }

    @Test
    void disabledSectionIsExcluded() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId()))
                .thenReturn(List.of(override(2, false, null)));

        List<Section> result = service.effectiveSections(course, companyId);
        assertThat(result).extracting(Section::getPosition).containsExactly(1, 3);
    }

    @Test
    void courseWithAllSectionsDisabledIsNotVisible() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 2);
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId()))
                .thenReturn(List.of(override(1, false, null), override(2, false, null)));

        assertThat(service.isVisible(course, companyId)).isFalse();
        assertThat(service.effectiveSections(course, companyId)).isEmpty();
    }

    @Test
    void displayPositionReordersSections() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        // Company wants lesson 3 first, then 1, then 2.
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId())).thenReturn(List.of(
                override(3, true, 1),
                override(1, true, 2),
                override(2, true, 3)));

        List<Section> result = service.effectiveSections(course, companyId);
        assertThat(result).extracting(Section::getPosition).containsExactly(3, 1, 2);
    }

    @Test
    void sectionsWithoutOverridesKeepNaturalPositionAmongReordered() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        // Only lesson 3 is pulled to the front; 1 and 2 keep their natural order.
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId()))
                .thenReturn(List.of(override(3, true, 0)));

        List<Section> result = service.effectiveSections(course, companyId);
        assertThat(result).extracting(Section::getPosition).containsExactly(3, 1, 2);
    }

    @Test
    void effectiveIndexAndPreviousEffectiveSkipDisabledMiddleSection() {
        // Sections 1,2,3; lesson 2 is disabled for this company. Lesson 3 must
        // gate on lesson 1 (not the hidden lesson 2), and be reindexed to 1,
        // not 2 — otherwise its drip-release window would be wrong.
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        Section s1 = course.getSections().get(0);
        Section s3 = course.getSections().get(2);
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId()))
                .thenReturn(List.of(override(2, false, null)));

        assertThat(service.effectiveIndex(course, s3, companyId)).isEqualTo(1);
        assertThat(service.previousEffective(course, s3, companyId)).isEqualTo(s1);
        assertThat(service.nextEffective(course, s1, companyId)).isEqualTo(s3);
    }

    @Test
    void effectiveIndexIsNegativeOneForHiddenSection() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        Section s2 = course.getSections().get(1);
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId()))
                .thenReturn(List.of(override(2, false, null)));

        assertThat(service.effectiveIndex(course, s2, companyId)).isEqualTo(-1);
    }

    @Test
    void previousEffectiveIsNullForFirstSection() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        Section s1 = course.getSections().get(0);
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId())).thenReturn(List.of());

        assertThat(service.previousEffective(course, s1, companyId)).isNull();
    }

    @Test
    void nextEffectiveIsNullForLastSection() {
        Course course = Fixtures.course("c", 1, LocalDate.now(), 3);
        Section s3 = course.getSections().get(2);
        when(overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId())).thenReturn(List.of());

        assertThat(service.nextEffective(course, s3, companyId)).isNull();
    }
}
