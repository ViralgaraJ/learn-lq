package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.DepartmentCatalog;
import com.viralgaraj.lms.repository.DepartmentCatalogRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Creates a company's departments, linking them to the catalogue. Shared by
 * company creation, the catalogue's "add to companies" and the per-company
 * "add department", so the linking rules live in one place. Depends only on
 * repositories so every service can use it without circular wiring.
 */
@Component
@RequiredArgsConstructor
public class DepartmentProvisioner {

    static final int MAX_NAME = 60;

    public enum Outcome { ADDED, LINKED, ALREADY_HAD }

    private final DepartmentRepository departmentRepository;
    private final DepartmentCatalogRepository catalogRepository;

    /**
     * Gives a company its copy of a standard department. A same-named department the
     * company already made itself is linked rather than duplicated.
     */
    public Outcome addStandard(Company company, DepartmentCatalog entry) {
        if (departmentRepository.findByCompanyAndCatalog_Id(company, entry.getId()).isPresent()) {
            return Outcome.ALREADY_HAD;
        }
        Optional<Department> sameName = departmentRepository.findByCompanyAndNameIgnoreCase(company, entry.getName());
        if (sameName.isPresent()) {
            Department d = sameName.get();
            if (d.getCatalog() != null) {
                return Outcome.ALREADY_HAD;
            }
            d.setCatalog(entry);
            d.setNameCustomised(false);
            return Outcome.LINKED;
        }
        departmentRepository.save(Department.builder().company(company).name(entry.getName()).catalog(entry).build());
        return Outcome.ADDED;
    }

    /**
     * Adds a department by name. Every department name exists once, in the catalogue:
     * a known name becomes the company's copy of that department, and a new name is
     * added to the catalogue first (not a default for new companies), so the next
     * company that types it joins the same department instead of creating a second one.
     */
    public Department addByName(Company company, String rawName) {
        String name = validName(rawName);
        if (departmentRepository.existsByCompanyAndNameIgnoreCase(company, name)) {
            throw new ConflictException(company.getName() + " already has " + name + ".");
        }
        DepartmentCatalog entry = catalogRepository.findByNameIgnoreCase(name).orElse(null);
        if (entry != null && !entry.isActive()) {
            throw new BadRequestException(entry.getName()
                    + " is archived in the department catalogue. Restore it there first.");
        }
        if (entry != null) {
            // The company may have it under a local name (e.g. Engineering renamed to "Tech").
            Optional<Department> own = departmentRepository.findByCompanyAndCatalog_Id(company, entry.getId());
            if (own.isPresent()) {
                throw new ConflictException(company.getName() + " already has " + entry.getName()
                        + " (named \"" + own.get().getName() + "\" there).");
            }
        } else {
            entry = catalogRepository.save(DepartmentCatalog.builder().name(name).active(true).build());
        }
        return departmentRepository.save(Department.builder()
                .company(company)
                .name(entry.getName())
                .catalog(entry)
                .build());
    }

    /**
     * A company may rename its copy of a department locally, but not to the name of a
     * different department: that would show two departments under one name.
     */
    public void assertLocalNameAllowed(Department department, String name) {
        catalogRepository.findByNameIgnoreCase(name)
                .filter(e -> department.getCatalog() == null || !e.getId().equals(department.getCatalog().getId()))
                .ifPresent(e -> {
                    throw new ConflictException(e.getName() + " is a separate department. Add "
                            + department.getCompany().getName() + " to it from the Departments page instead.");
                });
    }

    /** Departments chosen while creating a company: catalogue picks plus company-only names. */
    public void provision(Company company, List<UUID> catalogIds, List<String> customNames) {
        Set<UUID> ids = catalogIds == null ? Set.of() : new LinkedHashSet<>(catalogIds);
        for (UUID id : ids) {
            DepartmentCatalog entry = catalogRepository.findById(id)
                    .orElseThrow(() -> ResourceNotFoundException.of("Standard department", id));
            if (!entry.isActive()) {
                throw new BadRequestException(entry.getName() + " is archived and can't be added.");
            }
            addStandard(company, entry);
        }
        if (customNames != null) {
            for (String raw : customNames) {
                String name = validName(raw);
                if (!departmentRepository.existsByCompanyAndNameIgnoreCase(company, name)) {
                    addByName(company, name);
                }
            }
        }
    }

    public static String validName(String raw) {
        String name = raw == null ? "" : raw.trim().replaceAll("\\s+", " ");
        if (name.length() < 2 || name.length() > MAX_NAME) {
            throw new BadRequestException("Department name must be between 2 and " + MAX_NAME + " characters.");
        }
        return name;
    }
}
