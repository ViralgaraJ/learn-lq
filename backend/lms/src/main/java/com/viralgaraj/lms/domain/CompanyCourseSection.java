package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/**
 * One company's override for one lesson of a (globally shared) course: whether
 * it's included in that company's curriculum, and where it sits in their
 * lesson order. No row for a (company, course, section) means "included at
 * its natural position" — the default for every company.
 */
@Entity
@Table(name = "company_course_sections",
        uniqueConstraints = @UniqueConstraint(columnNames = {"company_id", "course_id", "section_position"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CompanyCourseSection {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "course_id", nullable = false)
    private Course course;

    /** The lesson's real, stable position within the course (= sectionId on the wire). */
    @Column(name = "section_position", nullable = false)
    private int sectionPosition;

    @Column(nullable = false)
    @Builder.Default
    private boolean enabled = true;

    /** Where this lesson sits in the company's own order; null = keep its natural position. */
    @Column(name = "display_position")
    private Integer displayPosition;
}
