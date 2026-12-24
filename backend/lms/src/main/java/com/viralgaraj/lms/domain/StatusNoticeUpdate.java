package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/** A progress note on an incident or maintenance; {@code resolved} marks the one that closed it. */
@Entity
@Table(name = "status_notice_updates")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StatusNoticeUpdate {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "notice_id", nullable = false)
    private StatusNotice notice;

    @Column(nullable = false, length = 2000)
    private String message;

    @Column(nullable = false)
    private boolean resolved;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
