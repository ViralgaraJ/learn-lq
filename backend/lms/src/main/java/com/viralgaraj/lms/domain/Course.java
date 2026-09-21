package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.CourseLevel;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "courses",
        uniqueConstraints = {
                @UniqueConstraint(columnNames = {"slug"}),
                @UniqueConstraint(columnNames = {"phase"})
        })
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Course extends Auditable {

    /** Drafts (unpublished) stay out of everything employees, HR, analytics and emails see. */
    public static List<Course> publishedOnly(List<Course> courses) {
        return courses.stream().filter(Course::isPublished).toList();
    }

    // The course catalog is GLOBAL (shared by all companies) — no company FK.

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private String slug;

    @Column(nullable = false)
    private int phase;

    @Column(nullable = false)
    private String title;

    private String subtitle;

    @Column(name = "total_duration")
    private String totalDuration;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CourseLevel level;

    @Column(name = "thumbnail_url")
    private String thumbnailUrl;

    @Column(name = "is_published", nullable = false)
    @Builder.Default
    private boolean published = true;

    // ─── Drip schedule defaults ───
    @Column(name = "default_start_date", nullable = false)
    private LocalDate defaultStartDate;

    @Column(name = "videos_per_release", nullable = false)
    @Builder.Default
    private int videosPerRelease = 2;

    @Column(name = "release_interval_days", nullable = false)
    @Builder.Default
    private int releaseIntervalDays = 7;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "course_presenters",
            joinColumns = @JoinColumn(name = "course_id"),
            inverseJoinColumns = @JoinColumn(name = "presenter_id"))
    @Builder.Default
    private Set<Presenter> presenters = new LinkedHashSet<>();

    @OneToMany(mappedBy = "course", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    @Builder.Default
    private List<Section> sections = new ArrayList<>();

    public void addSection(Section section) {
        section.setCourse(this);
        this.sections.add(section);
    }
}
