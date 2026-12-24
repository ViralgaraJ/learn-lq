package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.CompanyCourseSection;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.repository.CompanyCourseRepository;
import com.viralgaraj.lms.repository.CompanyCourseSectionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Resolves each company's own view of the (single, shared) course catalog:
 * which courses it has been granted at all, and within those, which lessons
 * are included and in what order. {@code companyId == null} (platform admin
 * authoring, or an anonymous caller) always sees the raw, unfiltered catalog.
 */
@Service
@RequiredArgsConstructor
public class CompanyCatalogService {

    private final CompanyCourseRepository companyCourseRepository;
    private final CompanyCourseSectionRepository overrideRepository;

    @Transactional(readOnly = true)
    public List<Section> effectiveSections(Course course, UUID companyId) {
        List<Section> all = course.getSections(); // already position-ordered via @OrderBy
        if (companyId == null) {
            return all;
        }
        if (!companyCourseRepository.existsByCompany_IdAndCourse_Id(companyId, course.getId())) {
            return List.of(); // course not granted to this company — invisible, same as unpublished
        }
        List<CompanyCourseSection> overrides = overrideRepository.findByCompany_IdAndCourse_Id(companyId, course.getId());
        if (overrides.isEmpty()) {
            return all;
        }
        Map<Integer, CompanyCourseSection> byPosition = overrides.stream()
                .collect(Collectors.toMap(CompanyCourseSection::getSectionPosition, o -> o));
        return all.stream()
                .filter(s -> {
                    CompanyCourseSection o = byPosition.get(s.getPosition());
                    return o == null || o.isEnabled();
                })
                .sorted(Comparator.comparingInt(s -> {
                    CompanyCourseSection o = byPosition.get(s.getPosition());
                    return o != null && o.getDisplayPosition() != null ? o.getDisplayPosition() : s.getPosition();
                }))
                .toList();
    }

    @Transactional(readOnly = true)
    public boolean isVisible(Course course, UUID companyId) {
        return !effectiveSections(course, companyId).isEmpty();
    }

    /** 0-based index of {@code section} in the company's effective order, or -1 if hidden for them. */
    @Transactional(readOnly = true)
    public int effectiveIndex(Course course, Section section, UUID companyId) {
        return effectiveSections(course, companyId).indexOf(section);
    }

    /** The lesson before {@code section} in the company's effective order, or null if it's first (or hidden). */
    @Transactional(readOnly = true)
    public Section previousEffective(Course course, Section section, UUID companyId) {
        List<Section> eff = effectiveSections(course, companyId);
        int idx = eff.indexOf(section);
        return idx > 0 ? eff.get(idx - 1) : null;
    }

    /** The lesson after {@code section} in the company's effective order, or null if it's last (or hidden). */
    @Transactional(readOnly = true)
    public Section nextEffective(Course course, Section section, UUID companyId) {
        List<Section> eff = effectiveSections(course, companyId);
        int idx = eff.indexOf(section);
        return idx >= 0 && idx < eff.size() - 1 ? eff.get(idx + 1) : null;
    }
}
