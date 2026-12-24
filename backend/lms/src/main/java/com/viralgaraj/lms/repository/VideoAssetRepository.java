package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.VideoAsset;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface VideoAssetRepository extends JpaRepository<VideoAsset, UUID> {

    Optional<VideoAsset> findBySection(Section section);

    /** Any one ready video: the status page checks storage by looking up its playlist. */
    Optional<VideoAsset> findFirstByStatusAndHlsManifestKeyIsNotNull(com.viralgaraj.lms.domain.enums.VideoAssetStatus status);

    long countBySection_Course_IdAndStatus(UUID courseId, com.viralgaraj.lms.domain.enums.VideoAssetStatus status);

    Optional<VideoAsset> findBySection_Course_SlugAndSection_Position(String courseSlug, int position);

    /** (sectionId, durationSeconds) of every ready video with a known length in these courses. */
    @Query("""
            select va.section.id, va.durationSeconds from VideoAsset va
            where va.section.course.id in :courseIds
              and va.status = com.viralgaraj.lms.domain.enums.VideoAssetStatus.READY
              and va.durationSeconds > 0
            """)
    List<Object[]> readyLengths(@Param("courseIds") Collection<UUID> courseIds);
}
