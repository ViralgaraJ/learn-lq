package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.CompanyEmailSettings;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface CompanyEmailSettingsRepository extends JpaRepository<CompanyEmailSettings, UUID> {
}
