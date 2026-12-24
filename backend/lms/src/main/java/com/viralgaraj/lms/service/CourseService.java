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
import com.viralgaraj.lms.dto.CatalogDtos.LessonUsage;
import com.viralgaraj.lms.dto.CatalogDtos.SectionInput;
import com.viralgaraj.lms.repository.CompanyCourseSectionRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import com.viralgaraj.lms.dto.CatalogDtos.CourseAdminRow;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.repository.PresenterRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.HashMap;
import java.math.BigDecimal;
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
    private final VideoAssetRepository videoAssetRepository;
    private final QuizRepository quizRepository;
    private final VideoProgressRepository videoProgressRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final com.viralgaraj.lms.repository.EmailNotificationLogRepository emailLogRepository;

    private static final java.util.regex.Pattern SLUG = java.util.regex.Pattern.compile("^[a-z0-9]+(-[a-z0-9]+)*$");

    /**
     * ADMIN (authoring) and unauthenticated callers see the raw, shared
     * catalog. Everyone else sees their own company's curriculum: courses
     * with no visible lessons for that company are omitted entirely.
     */
    @Transactional(readOnly = true)
    public List<CourseResponse> list() {
        UUID companyId = SecurityUtils.currentCompanyIdOrNull();
        boolean drafts = canSeeDrafts();
        List<Course> courses = courseRepository.findAllByOrderByPhaseAsc().stream()
                .filter(c -> drafts || c.isPublished())
                .toList();
        Map<UUID, BigDecimal> lengths = lessonLengths(courses);
        return courses.stream()
                .map(c -> toCompanyResponse(c, companyId, lengths))
                .filter(Objects::nonNull)
                .toList();
    }

    @Transactional(readOnly = true)
    public CourseResponse get(String slug) {
        Course course = courseRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Series", slug));
        if (!course.isPublished() && !canSeeDrafts()) {
            throw ResourceNotFoundException.of("Series", slug);
        }
        UUID companyId = SecurityUtils.currentCompanyIdOrNull();
        CourseResponse response = toCompanyResponse(course, companyId, lessonLengths(List.of(course)));
        if (response == null) {
            // Hidden from this company entirely — behave as if it doesn't exist.
            throw ResourceNotFoundException.of("Series", slug);
        }
        return response;
    }

    private static boolean canSeeDrafts() {
        try {
            return SecurityUtils.isAdmin();
        } catch (org.springframework.security.access.AccessDeniedException ex) {
            return false; // unauthenticated
        }
    }

    @Transactional(readOnly = true)
    public List<CourseAdminRow> adminOverview() {
        List<Course> courses = courseRepository.findAllByOrderByPhaseAsc();
        Map<UUID, BigDecimal> lengths = lessonLengths(courses);
        return courses.stream().map(c -> {
            int sections = c.getSections().size();
            String total = com.viralgaraj.lms.dto.LessonLengths.total(
                    c.getSections().stream().map(s -> lengths.get(s.getId())).toList());
            return new CourseAdminRow(
                    c.getSlug(), c.getPhase(), c.getTitle(), c.getSubtitle(), c.getLevel().name(), total,
                    c.isPublished(), sections,
                    (int) videoAssetRepository.countBySection_Course_IdAndStatus(c.getId(), VideoAssetStatus.READY),
                    (int) quizRepository.countByCourse_Id(c.getId()),
                    c.getPresenters().size(),
                    c.getPresenters().stream().map(Presenter::getSlug).sorted().toList(),
                    (int) videoProgressRepository.countEmployees(c.getId()),
                    sections == 0 ? 0 : (int) videoProgressRepository.completedLessonCounts(c.getId()).stream().filter(n -> n >= sections).count(),
                    c.getDefaultStartDate(), c.getVideosPerRelease(), c.getReleaseIntervalDays(), c.getUpdatedAt(),
                    videoProgressRepository.existsBySection_Course_Id(c.getId()) || quizAttemptRepository.existsByQuiz_Course_Id(c.getId()));
        }).toList();
    }

    @Transactional
    public CourseResponse setPublished(String slug, boolean published) {
        Course course = requireBySlug(slug);
        course.setPublished(published);
        return CourseResponse.from(course, lessonLengths(List.of(course)));
    }

    @Transactional
    public void delete(String slug) {
        Course course = requireBySlug(slug);
        if (videoProgressRepository.existsBySection_Course_Id(course.getId())
                || quizAttemptRepository.existsByQuiz_Course_Id(course.getId())) {
            throw new ConflictException("Employees have already started \"" + course.getTitle()
                    + "\". Unpublish it instead to hide it without losing their progress.");
        }
        courseRepository.delete(course);
    }

    /** Real lengths of the processed lesson videos in these courses, by section id. */
    private Map<UUID, BigDecimal> lessonLengths(List<Course> courses) {
        if (courses.isEmpty()) {
            return Map.of();
        }
        Map<UUID, BigDecimal> out = new HashMap<>();
        for (Object[] row : videoAssetRepository.readyLengths(courses.stream().map(Course::getId).toList())) {
            out.put((UUID) row[0], (BigDecimal) row[1]);
        }
        return out;
    }

    private CourseResponse toCompanyResponse(Course course, UUID companyId, Map<UUID, BigDecimal> lengths) {
        List<Section> sections = companyCatalogService.effectiveSections(course, companyId);
        if (companyId != null && sections.isEmpty()) {
            return null; // no lessons visible to this company — course doesn't exist for them
        }
        return CourseResponse.from(course, sections, lengths);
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
                throw new BadRequestException("Series " + slug + " has no lesson at position " + i.position());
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
                .orElseThrow(() -> ResourceNotFoundException.of("Series", slug));
    }

    @Transactional
    public CourseResponse create(CourseInput input) {
        if (!SLUG.matcher(input.slug()).matches() || input.slug().length() > 80) {
            throw new BadRequestException("Slug must be lowercase letters, numbers and dashes (max 80 characters).");
        }
        if (courseRepository.existsBySlug(input.slug())) {
            throw new ConflictException("Series already exists: " + input.slug());
        }
        if (courseRepository.existsByPhase(input.phase())) {
            throw new ConflictException("Phase " + input.phase() + " is already used by another series.");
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
        // New courses start as drafts: invisible to employees until an admin publishes them
        // (typically once the lesson videos are uploaded and companies have access).
        course.setPublished(false);
        applyPresenters(course, input.presenterIds());
        applySections(course, input.sections());
        Course saved = courseRepository.save(course);
        return CourseResponse.from(saved, lessonLengths(List.of(saved)));
    }

    @Transactional
    public CourseResponse update(String slug, CourseInput input) {
        Course course = courseRepository.findBySlug(slug)
                .orElseThrow(() -> ResourceNotFoundException.of("Series", slug));
        if (courseRepository.existsByPhaseAndSlugNot(input.phase(), slug)) {
            throw new ConflictException("Phase " + input.phase() + " is already used by another series.");
        }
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
        mergeSections(course, input.sections());
        courseRepository.saveAndFlush(course);
        return CourseResponse.from(course, lessonLengths(List.of(course)));
    }

    /**
     * Updates lessons in place. Each input lesson says where it was ({@code from}, its
     * position when the editor loaded) and where it goes ({@code id}, its new position),
     * so a reorder moves the lesson row itself: its video, quiz and every employee's
     * progress (all tied to the row) go with it, and the position-keyed rows (company
     * curriculum overrides, the deadline-email log) are renumbered to match. Lessons are
     * never deleted and re-created, and one dropped from the list is only removed when
     * nothing is attached to it. Clients that don't send {@code from} get the old
     * behaviour: lessons matched by position.
     */
    private void mergeSections(Course course, List<SectionInput> input) {
        if (input == null) {
            return;
        }
        if (input.isEmpty()) {
            throw new BadRequestException("A series needs at least one lesson.");
        }
        // New positions must be exactly 1..n.
        Set<Integer> targets = new java.util.HashSet<>();
        for (SectionInput s : input) {
            if (!targets.add(s.id())) {
                throw new BadRequestException("Lesson " + s.id() + " appears more than once.");
            }
        }
        for (int i = 1; i <= input.size(); i++) {
            if (!targets.contains(i)) {
                throw new BadRequestException("Lessons must be numbered 1 to " + input.size() + " without gaps.");
            }
        }

        Map<Integer, Section> existing = course.getSections().stream()
                .collect(Collectors.toMap(Section::getPosition, s -> s));
        boolean legacy = input.stream().allMatch(s -> s.from() == null);
        Map<Integer, Integer> moves = new java.util.LinkedHashMap<>(); // old position -> new position
        for (SectionInput s : input) {
            Integer from = legacy ? (existing.containsKey(s.id()) ? s.id() : null) : s.from();
            if (from == null) {
                continue;
            }
            if (!existing.containsKey(from)) {
                throw new BadRequestException("Lesson " + from + " no longer exists. Reload the page and try again.");
            }
            if (moves.put(from, s.id()) != null) {
                throw new BadRequestException("Lesson " + from + " appears more than once.");
            }
        }

        // Dropped lessons: only when nothing is attached.
        List<Section> removed = new ArrayList<>();
        for (Section section : existing.values()) {
            if (moves.containsKey(section.getPosition())) {
                continue;
            }
            if (videoAssetRepository.findBySection(section).isPresent()
                    || quizRepository.existsBySection(section)
                    || videoProgressRepository.existsBySection(section)) {
                throw new ConflictException("Lesson " + section.getPosition() + " (\"" + section.getTitle()
                        + "\") has a video, quiz or employee progress, so it can't be removed.");
            }
            removed.add(section);
        }
        removed.forEach(course.getSections()::remove);
        for (Section section : removed) {
            companyCourseSectionRepository.deletePosition(course.getId(), section.getPosition());
            emailLogRepository.deletePosition(course.getSlug(), section.getPosition());
        }

        // Renumber in two steps through negative positions, so no two lessons (or
        // override / log rows) ever hold the same position at the same moment.
        Map<Integer, Integer> changed = moves.entrySet().stream()
                .filter(e -> !e.getKey().equals(e.getValue()))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        if (!removed.isEmpty() || !changed.isEmpty()) {
            courseRepository.saveAndFlush(course);
        }
        if (!changed.isEmpty()) {
            changed.forEach((from, to) -> {
                existing.get(from).setPosition(-to);
                companyCourseSectionRepository.movePosition(course.getId(), from, -to);
                emailLogRepository.movePosition(course.getSlug(), from, -to);
            });
            courseRepository.saveAndFlush(course);
            changed.forEach((from, to) -> {
                existing.get(from).setPosition(to);
                companyCourseSectionRepository.movePosition(course.getId(), -to, to);
                emailLogRepository.movePosition(course.getSlug(), -to, to);
            });
            courseRepository.saveAndFlush(course);
        }

        for (SectionInput s : input) {
            Integer from = legacy ? (existing.containsKey(s.id()) ? s.id() : null) : s.from();
            if (from != null) {
                Section current = existing.get(from);
                current.setTitle(s.title());
                current.setDurationLabel(s.duration());
            } else {
                course.addSection(Section.builder()
                        .position(s.id())
                        .title(s.title())
                        .durationLabel(s.duration())
                        .build());
            }
        }
        course.getSections().sort(java.util.Comparator.comparingInt(Section::getPosition));
    }

    /** Admin: what is attached to each lesson (video, quiz, learners), for the course editor. */
    @Transactional(readOnly = true)
    public List<LessonUsage> lessonUsage(String slug) {
        Course course = requireBySlug(slug);
        return course.getSections().stream()
                .map(s -> new LessonUsage(
                        s.getPosition(),
                        videoAssetRepository.findBySection(s).map(a -> a.getStatus().name()).orElse(null),
                        quizRepository.existsBySection(s),
                        videoProgressRepository.countBySection(s)))
                .toList();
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
        if (sections == null || sections.isEmpty()) {
            throw new BadRequestException("A series needs at least one lesson.");
        }
        Set<Integer> positions = sections.stream().map(SectionInput::id).collect(Collectors.toSet());
        for (int i = 1; i <= sections.size(); i++) {
            if (!positions.contains(i)) {
                throw new BadRequestException("Lessons must be numbered 1 to " + sections.size() + " without gaps.");
            }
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
