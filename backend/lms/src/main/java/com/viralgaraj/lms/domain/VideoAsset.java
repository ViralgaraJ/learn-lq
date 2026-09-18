package com.viralgaraj.lms.domain;

import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * The HLS package for one section, stored in the private object bucket.
 * {@code hlsManifestKey} is the object key of the master .m3u8; segments live
 * alongside it under the same prefix.
 */
@Entity
@Table(name = "video_assets")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VideoAsset {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "section_id", nullable = false, unique = true)
    private Section section;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private VideoAssetStatus status = VideoAssetStatus.PENDING;

    @Column(name = "source_key", length = 500)
    private String sourceKey;

    @Column(name = "hls_manifest_key", length = 500)
    private String hlsManifestKey;

    @Column(name = "duration_seconds", precision = 10, scale = 2)
    private BigDecimal durationSeconds;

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
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public boolean isReady() {
        return status == VideoAssetStatus.READY;
    }
}
