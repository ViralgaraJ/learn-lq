package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.PlatformSettings;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface PlatformSettingsRepository extends JpaRepository<PlatformSettings, UUID> {

    Optional<PlatformSettings> findFirstByOrderByCreatedAtAsc();
}
