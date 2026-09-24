package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.PlatformSettings;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface PlatformSettingsRepository extends JpaRepository<PlatformSettings, Short> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM PlatformSettings s WHERE s.id = :id")
    Optional<PlatformSettings> findByIdForUpdate(@Param("id") short id);
}
