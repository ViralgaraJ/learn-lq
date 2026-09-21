package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.VideoAsset;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface VideoAssetRepository extends JpaRepository<VideoAsset, UUID> {

    Optional<VideoAsset> findBySection(Section section);

    long countBySection_Course_IdAndStatus(UUID courseId, com.viralgaraj.lms.domain.enums.VideoAssetStatus status);

    Optional<VideoAsset> findBySection_Course_SlugAndSection_Position(String courseSlug, int position);
}
