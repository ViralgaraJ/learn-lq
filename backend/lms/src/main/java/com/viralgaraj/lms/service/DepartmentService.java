package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.dto.DepartmentDtos.DepartmentDetail;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DepartmentService {

    private static final int MAX_NAME = 60;

    private final DepartmentRepository departmentRepository;
    private final CompanyService companyService;
    private final UserRepository userRepository;
    private final DepartmentProvisioner provisioner;

    /**
     * Department names for a company. HR/EMPLOYEE are forced to their own
     * company; ADMIN may pass a {@code companyId} (or null = all companies,
     * returning the distinct union of names).
     */
    @Transactional(readOnly = true)
    public List<String> list(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        if (scope == null) {
            // Across companies, a company's copy of a standard department is listed under
            // the catalogue name, so "Tech" (Acme's Engineering) groups with Engineering.
            return departmentRepository.findAll().stream()
                    .map(Department::standardName).distinct().sorted(String.CASE_INSENSITIVE_ORDER).toList();
        }
        return departmentRepository.findByCompanyOrderByNameAsc(companyService.requireById(scope))
                .stream().map(Department::getName).toList();
    }

    /**
     * Public sign-up form: the department names of one active company, so a new user can
     * pick theirs. An unknown or inactive company has none to show.
     */
    @Transactional(readOnly = true)
    public List<String> listForRegistration(UUID companyId) {
        // Not requireById: its exception would mark this transaction rollback-only (a 500).
        return companyService.findById(companyId)
                .filter(Company::isActive)
                .map(company -> departmentRepository.findByCompanyOrderByNameAsc(company)
                        .stream().map(Department::getName).toList())
                .orElse(List.of());
    }

    /** Every department with its headcount. ADMIN sees all companies (or the one passed in). */
    @Transactional(readOnly = true)
    public List<DepartmentDetail> details(UUID companyId) {
        UUID scope = SecurityUtils.resolveCompanyScope(companyId);
        List<Department> departments = scope == null
                ? departmentRepository.findAll()
                : departmentRepository.findByCompanyOrderByNameAsc(companyService.requireById(scope));
        Map<UUID, long[]> counts = new HashMap<>();
        for (Object[] row : userRepository.countMembersByDepartment()) {
            counts.put((UUID) row[0], new long[]{((Number) row[1]).longValue(), ((Number) row[2]).longValue()});
        }
        return departments.stream()
                .sorted(java.util.Comparator.comparing((Department d) -> d.getCompany().getName(), String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(Department::getName, String.CASE_INSENSITIVE_ORDER))
                .map(d -> {
                    long[] c = counts.getOrDefault(d.getId(), new long[]{0, 0});
                    return new DepartmentDetail(d.getId().toString(), d.getName(), d.getCompany().getId().toString(),
                            d.getCompany().getName(), (int) c[0], (int) c[1], d.getCreatedAt(),
                            d.getCatalog() != null ? d.getCatalog().getId().toString() : null,
                            d.getCatalog() != null ? d.getCatalog().getName() : null);
                })
                .toList();
    }

    @Transactional
    public DepartmentDetail rename(UUID id, String name) {
        Department department = requireDepartment(id);
        String trimmed = validName(name);
        departmentRepository.findByCompanyAndNameIgnoreCase(department.getCompany(), trimmed)
                .filter(other -> !other.getId().equals(id))
                .ifPresent(other -> {
                    throw new ConflictException("Department already exists: " + trimmed);
                });
        provisioner.assertLocalNameAllowed(department, trimmed);
        department.setName(trimmed);
        // A local rename of a standard department stays linked (reports still count it),
        // but catalogue renames stop overwriting it. Renaming back re-syncs it.
        department.setNameCustomised(department.getCatalog() != null
                && !trimmed.equals(department.getCatalog().getName()));
        return detail(department);
    }

    /**
     * Delete by id. A department with people in it is only removed once they have
     * somewhere to go: {@code moveToId} (another department of the same company)
     * or {@code unassign=true} to leave them without a department. Otherwise the
     * delete is refused so nobody is silently orphaned.
     */
    @Transactional
    public void deleteById(UUID id, UUID moveToId, boolean unassign) {
        Department department = requireDepartment(id);
        long members = userRepository.countByDepartment_Id(id);
        if (members > 0) {
            if (moveToId != null) {
                Department target = requireDepartment(moveToId);
                if (target.getId().equals(id) || !target.getCompany().getId().equals(department.getCompany().getId())) {
                    throw new BadRequestException("Choose another department in the same company.");
                }
                userRepository.moveDepartmentMembers(id, target);
            } else if (unassign) {
                userRepository.unassignDepartmentMembers(id);
            } else {
                throw new ConflictException(department.getName() + " has " + members + " member"
                        + (members == 1 ? "" : "s") + ". Move them to another department or leave them unassigned.");
            }
        }
        departmentRepository.delete(department);
    }

    @Transactional
    public List<String> create(String name, UUID companyId) {
        Company company = resolveCompany(companyId);
        // Links to the catalogue automatically when the name is a standard department.
        provisioner.addByName(company, name);
        return list(company.getId());
    }

    @Transactional
    public List<String> remove(String name, UUID companyId) {
        Company company = resolveCompany(companyId);
        Department department = departmentRepository.findByCompanyAndNameIgnoreCase(company, name)
                .orElseThrow(() -> ResourceNotFoundException.of("Department", name));
        long members = userRepository.countByDepartment_Id(department.getId());
        if (members > 0) {
            throw new ConflictException(department.getName() + " still has " + members
                    + " member" + (members == 1 ? "" : "s") + ". Move them to another department first.");
        }
        departmentRepository.delete(department);
        return list(company.getId());
    }

    private Department requireDepartment(UUID id) {
        Department department = departmentRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Department", id));
        SecurityUtils.assertSameCompanyOrAdmin(department.getCompany().getId());
        return department;
    }

    private DepartmentDetail detail(Department d) {
        return new DepartmentDetail(d.getId().toString(), d.getName(), d.getCompany().getId().toString(),
                d.getCompany().getName(), 0, 0, d.getCreatedAt(),
                d.getCatalog() != null ? d.getCatalog().getId().toString() : null,
                d.getCatalog() != null ? d.getCatalog().getName() : null);
    }

    private static String validName(String raw) {
        return DepartmentProvisioner.validName(raw);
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
