package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/** A lesson within a course. {@code position} is the 1-based sectionId the API keys on. */
@Entity
@Table(name = "sections",
        uniqueConstraints = @UniqueConstraint(columnNames = {"course_id", "position"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Section extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "course_id", nullable = false)
    private Course course;

    /** 1-based lesson number (= sectionId on the wire). */
    @Column(nullable = false)
    private int position;

    @Column(nullable = false)
    private String title;

    @Column(name = "duration_label")
    private String durationLabel;
}
