package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.DepartmentCatalog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DepartmentCatalogRepository extends JpaRepository<DepartmentCatalog, UUID> {

    List<DepartmentCatalog> findAllByOrderBySortOrderAscNameAsc();

    Optional<DepartmentCatalog> findByNameIgnoreCase(String name);

    Optional<DepartmentCatalog> findByCodeIgnoreCase(String code);
}
