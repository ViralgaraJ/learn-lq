package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Company;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface CompanyRepository extends JpaRepository<Company, UUID> {

    Optional<Company> findFirstByOrderByCreatedAtAsc();

    boolean existsByNameIgnoreCase(String name);

    Optional<Company> findByNameIgnoreCase(String name);

    Optional<Company> findByDomainIgnoreCase(String domain);
}
