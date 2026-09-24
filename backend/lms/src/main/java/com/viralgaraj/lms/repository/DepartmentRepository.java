package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DepartmentRepository extends JpaRepository<Department, UUID> {

    List<Department> findByCompanyOrderByNameAsc(Company company);

    Optional<Department> findByCompanyAndNameIgnoreCase(Company company, String name);

    boolean existsByCompanyAndNameIgnoreCase(Company company, String name);

    Optional<Department> findByCompanyAndCatalog_Id(Company company, UUID catalogId);

    List<Department> findByCatalog_Id(UUID catalogId);
}
