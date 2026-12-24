package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Presenter;
import com.viralgaraj.lms.domain.Section;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.util.Comparator;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Course + presenter payloads (mirror src/data/courses.ts and presenters.ts). */
public final class CatalogDtos {

    private CatalogDtos() {
    }

    public record ScheduleDto(LocalDate startDate, int videosPerRelease, int releaseIntervalDays) {
    }

    /** {@code duration} is the processed video's real length ("12:24"), or null when there's none yet. */
    public record SectionDto(int id, String title, String duration, boolean completed) {
        static SectionDto from(Section s, Map<UUID, BigDecimal> lengths) {
            BigDecimal secs = lengths.get(s.getId());
            return new SectionDto(s.getPosition(), s.getTitle(), secs == null ? null : LessonLengths.clock(secs), false);
        }
    }

    public record CourseResponse(
            String slug,
            int phase,
            String title,
            String subtitle,
            String totalDuration,
            String level,
            List<String> presenterIds,
            List<SectionDto> sections,
            ScheduleDto schedule) {

        public static CourseResponse from(Course c, Map<UUID, BigDecimal> lengths) {
            return from(c, c.getSections().stream().sorted(Comparator.comparingInt(Section::getPosition)).toList(), lengths);
        }

        /**
         * Builds the response from a specific (already company-filtered/ordered) section list.
         * Lesson lengths and the series total come from the processed videos ({@code lengths},
         * by section id), never from typed-in labels.
         */
        public static CourseResponse from(Course c, List<Section> sections, Map<UUID, BigDecimal> lengths) {
            List<String> presenterIds = c.getPresenters().stream()
                    .map(Presenter::getSlug)
                    .sorted()
                    .toList();
            List<SectionDto> sectionDtos = sections.stream().map(s -> SectionDto.from(s, lengths)).toList();
            String total = LessonLengths.total(sections.stream().map(s -> lengths.get(s.getId())).toList());
            return new CourseResponse(
                    c.getSlug(), c.getPhase(), c.getTitle(), c.getSubtitle(), total,
                    c.getLevel().name(), presenterIds, sectionDtos,
                    new ScheduleDto(c.getDefaultStartDate(), c.getVideosPerRelease(), c.getReleaseIntervalDays()));
        }
    }

    /** Admin course-management row: catalog fields plus content and employee stats. */
    public record CourseAdminRow(
            String slug,
            int phase,
            String title,
            String subtitle,
            String level,
            String totalDuration,
            boolean published,
            int sections,
            int videosReady,
            int quizzes,
            int presenters,
            List<String> presenterIds,
            /** Active employees who started it: watched any part of any lesson (same definition as analytics). */
            int employees,
            int completed,
            LocalDate startDate,
            int videosPerRelease,
            int releaseIntervalDays,
            java.time.Instant updatedAt,
            /** Anyone (deactivated included) has progress or quiz attempts: it can't be deleted, only unpublished. */
            boolean hasLearnerData) {
    }

    /** One lesson's inclusion/order for a specific company, for the admin curriculum editor. */
    public record CompanySectionConfigDto(int position, String title, boolean enabled, Integer displayPosition) {
    }

    public record CompanySectionConfigInput(@Min(1) int position, boolean enabled, Integer displayPosition) {
    }

    /**
     * {@code id} is the lesson's new position (1..n in list order). {@code from} is the
     * position it had when the editor loaded (null for a new lesson), so reordering and
     * deleting keep each lesson's video, quiz and progress with the right lesson.
     */
    public record SectionInput(
            @Min(1) int id,
            @NotBlank String title,
            String duration,
            @Min(1) Integer from) {

        public SectionInput(int id, String title, String duration) {
            this(id, title, duration, null);
        }
    }

    /** What hangs off a lesson, so the editor can show it and protect it from deletion. */
    public record LessonUsage(int position, String videoStatus, boolean hasQuiz, long learners) {

        /** A lesson with any of these can't be removed. */
        public boolean inUse() {
            return videoStatus != null || hasQuiz || learners > 0;
        }
    }

    public record CourseInput(
            @NotBlank String slug,
            @Min(1) int phase,
            @NotBlank String title,
            String subtitle,
            String totalDuration,
            @NotBlank String level,
            List<String> presenterIds,
            @Valid List<SectionInput> sections,
            @NotNull @Valid ScheduleDto schedule) {
    }

    public record SocialDto(String kind, String label, String href) {
    }

    public record PresenterInput(
            @NotBlank String id,
            @NotBlank String name,
            @NotBlank String title,
            String photoUrl,
            String bio,
            List<SocialDto> socials) {
    }

    public record PresenterResponse(
            String id,
            String name,
            String title,
            String photoUrl,
            String bio,
            List<SocialDto> socials) {

        public static PresenterResponse from(Presenter p) {
            List<SocialDto> socials = p.getSocials().stream()
                    .map(s -> new SocialDto(s.getKind(), s.getLabel(), s.getHref()))
                    .toList();
            return new PresenterResponse(p.getSlug(), p.getName(), p.getTitle(), p.getPhotoUrl(), p.getBio(), socials);
        }
    }
}
