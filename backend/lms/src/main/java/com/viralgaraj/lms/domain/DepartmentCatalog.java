package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/**
 * A standard department, defined once and added to any number of companies.
 * Each company holds its own {@link Department} linked back here, so reports can
 * compare "Engineering" across companies even where a company renamed its copy.
 */
@Entity
@Table(name = "department_catalog")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DepartmentCatalog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 60)
    private String name;

    /** Short code for exports and cost-centre mapping, e.g. ENG. */
    @Column(length = 12)
    private String code;

    @Column(length = 200)
    private String description;

    /** Pre-ticked when a new company is created. */
    @Column(name = "is_default", nullable = false)
    @Builder.Default
    private boolean defaultForNewCompanies = false;

    /** Archived entries stay linked to existing departments but are no longer offered. */
    @Column(nullable = false)
    @Builder.Default
    private boolean active = true;

    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private int sortOrder = 100;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        if (updatedAt == null) {
            updatedAt = now;
        }
    }
}
