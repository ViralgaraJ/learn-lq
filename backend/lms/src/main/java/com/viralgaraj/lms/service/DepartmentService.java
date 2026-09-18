package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DepartmentService {

    private final DepartmentRepository departmentRepository;
    private final CompanyService companyService;

    /**
     * Department names for a company. HR/EMPLOYEE are forced to their own
     * company; ADMIN may pass a {@code companyId} (or null = all companies,
     * returning the distinct union of names).
     */
    @Transactional(readOnly = true)
    public List<String> list(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        if (scope == null) {
            return departmentRepository.findAll().stream()
                    .map(Department::getName).distinct().sorted().toList();
        }
        return departmentRepository.findByCompanyOrderByNameAsc(companyService.requireById(scope))
                .stream().map(Department::getName).toList();
    }

    @Transactional
    public List<String> create(String name, UUID companyId) {
        Company company = resolveCompany(companyId);
        String trimmed = name.trim();
        if (departmentRepository.existsByCompanyAndNameIgnoreCase(company, trimmed)) {
            throw new ConflictException("Department already exists: " + trimmed);
        }
        departmentRepository.save(Department.builder().company(company).name(trimmed).build());
        return list(company.getId());
    }

    @Transactional
    public List<String> remove(String name, UUID companyId) {
        Company company = resolveCompany(companyId);
        Department department = departmentRepository.findByCompanyAndNameIgnoreCase(company, name)
                .orElseThrow(() -> ResourceNotFoundException.of("Department", name));
        departmentRepository.delete(department);
        return list(company.getId());
    }

    /** ADMIN targets the supplied company; everyone else uses their own. */
    private Company resolveCompany(UUID companyId) {
        UUID id = SecurityUtils.isAdmin() ? companyId : SecurityUtils.currentPrincipal().companyId();
        if (id == null) {
            throw new BadRequestException("A company is required.");
        }
        return companyService.requireById(id);
    }
}
