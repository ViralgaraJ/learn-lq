package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.enums.AuditCategory;
import com.viralgaraj.lms.domain.enums.Role;
import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/** One entry in the activity log: who changed what, when, and from where. Never updated. */
@Entity
@Table(name = "audit_events")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AuditEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    /** Null once the person is deleted; their name and email stay below. */
    @Column(name = "actor_id")
    private UUID actorId;

    @Column(name = "actor_name", nullable = false)
    private String actorName;

    @Column(name = "actor_email", nullable = false)
    private String actorEmail;

    @Enumerated(EnumType.STRING)
    @Column(name = "actor_role", nullable = false, length = 20)
    private Role actorRole;

    @Column(name = "company_id")
    private UUID companyId;

    @Column(name = "company_name")
    private String companyName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private AuditCategory category;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 60)
    private AuditAction action;

    @Column(name = "target_type", length = 30)
    private String targetType;

    @Column(name = "target_id")
    private UUID targetId;

    @Column(name = "target_label")
    private String targetLabel;

    @Column(nullable = false, length = 600)
    private String summary;

    /** JSON: {"changes":[{"field","from","to"}], "items":[...]} (see AuditService.Details). */
    @Column(columnDefinition = "text")
    private String details;

    @Column(length = 64)
    private String ip;

    @Column(length = 120)
    private String device;
}
