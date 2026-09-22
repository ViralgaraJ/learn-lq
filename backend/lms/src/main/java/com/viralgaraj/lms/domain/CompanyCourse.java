package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Grants a company access to one course of the (single, shared) catalog. A
 * course with no row here for a company is invisible to that company's HR and
 * employees, the same as an unpublished course is invisible to everyone —
 * see {@link com.viralgaraj.lms.service.CompanyCatalogService}. Admin
 * authoring (companyId == null) always bypasses this and sees every course.
 */
@Entity
@Table(name = "company_courses",
        uniqueConstraints = @UniqueConstraint(columnNames = {"company_id", "course_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CompanyCourse {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "course_id", nullable = false)
    private Course course;

    @Column(name = "assigned_at", nullable = false, updatable = false)
    private Instant assignedAt;

    @PrePersist
    void onCreate() {
        if (assignedAt == null) {
            assignedAt = Instant.now();
        }
    }
}
