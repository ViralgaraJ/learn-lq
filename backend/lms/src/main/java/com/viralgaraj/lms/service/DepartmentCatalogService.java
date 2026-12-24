package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.DepartmentCatalog;
import com.viralgaraj.lms.dto.DepartmentDtos.AddToCompaniesResult;
import com.viralgaraj.lms.dto.DepartmentDtos.CatalogCompanyUse;
import com.viralgaraj.lms.dto.DepartmentDtos.CatalogEntryRequest;
import com.viralgaraj.lms.dto.DepartmentDtos.CatalogEntryResponse;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.DepartmentCatalogRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The department catalogue (admin only): standard departments defined once and
 * added to any number of companies. Archiving an entry keeps every company's
 * existing department; it just stops being offered.
 */
@Service
@RequiredArgsConstructor
public class DepartmentCatalogService {

    private final DepartmentCatalogRepository catalogRepository;
    private final DepartmentRepository departmentRepository;
    private final CompanyRepository companyRepository;
    private final UserRepository userRepository;
    private final DepartmentProvisioner provisioner;
    private final DepartmentService departmentService;

    @Transactional(readOnly = true)
    public List<CatalogEntryResponse> list() {
        Map<UUID, Integer> members = memberCounts();
        Map<UUID, List<CatalogCompanyUse>> uses = new HashMap<>();
        for (Department d : departmentRepository.findAll()) {
            if (d.getCatalog() == null) {
                continue;
            }
            uses.computeIfAbsent(d.getCatalog().getId(), k -> new ArrayList<>()).add(new CatalogCompanyUse(
                    d.getCompany().getId().toString(), d.getCompany().getName(), d.getId().toString(), d.getName(),
                    members.getOrDefault(d.getId(), 0)));
        }
        uses.values().forEach(l -> l.sort(Comparator.comparing(CatalogCompanyUse::companyName, String.CASE_INSENSITIVE_ORDER)));
        return catalogRepository.findAllByOrderBySortOrderAscNameAsc().stream()
                .map(e -> toResponse(e, uses.getOrDefault(e.getId(), List.of())))
                .toList();
    }

    @Transactional
    public CatalogEntryResponse create(CatalogEntryRequest req) {
        String name = DepartmentProvisioner.validName(req.name());
        assertNameFree(name, null);
        String code = normalizeCode(req.code());
        assertCodeFree(code, null);
        DepartmentCatalog entry = catalogRepository.save(DepartmentCatalog.builder()
                .name(name)
                .code(code)
                .description(blankToNull(req.description()))
                .defaultForNewCompanies(Boolean.TRUE.equals(req.isDefault()))
                .active(req.active() == null || req.active())
                .sortOrder(req.sortOrder() != null ? req.sortOrder() : 100)
                .build());
        return toResponse(entry, List.of());
    }

    /**
     * Updates an entry. A new name is copied to every company's linked department
     * that the company hasn't renamed itself (and where it doesn't clash with
     * another department of that company).
     */
    @Transactional
    public CatalogEntryResponse update(UUID id, CatalogEntryRequest req) {
        DepartmentCatalog entry = requireEntry(id);
        if (req.name() != null) {
            String name = DepartmentProvisioner.validName(req.name());
            assertNameFree(name, id);
            if (!name.equals(entry.getName())) {
                entry.setName(name);
                for (Department d : departmentRepository.findByCatalog_Id(id)) {
                    boolean clash = departmentRepository.findByCompanyAndNameIgnoreCase(d.getCompany(), name)
                            .filter(other -> !other.getId().equals(d.getId())).isPresent();
                    if (!d.isNameCustomised() && !clash) {
                        d.setName(name);
                    }
                }
            }
        }
        if (req.code() != null) {
            String code = normalizeCode(req.code());
            assertCodeFree(code, id);
            entry.setCode(code);
        }
        if (req.description() != null) {
            entry.setDescription(blankToNull(req.description()));
        }
        if (req.isDefault() != null) {
            entry.setDefaultForNewCompanies(req.isDefault());
        }
        if (req.active() != null) {
            entry.setActive(req.active());
        }
        if (req.sortOrder() != null) {
            entry.setSortOrder(req.sortOrder());
        }
        entry.setUpdatedAt(Instant.now());
        return list().stream().filter(r -> r.id().equals(id.toString())).findFirst().orElseThrow();
    }

    /** "Delete" archives: companies keep their departments and people keep their assignment. */
    @Transactional
    public void archive(UUID id) {
        DepartmentCatalog entry = requireEntry(id);
        entry.setActive(false);
        entry.setDefaultForNewCompanies(false);
        entry.setUpdatedAt(Instant.now());
    }

    /**
     * Deletes a catalogue entry for good. Only one no company uses: a company's department
     * (and its people's assignment) must be removed from the company first, so nothing is lost.
     */
    @Transactional
    public void deletePermanently(UUID id) {
        DepartmentCatalog entry = requireEntry(id);
        int companies = departmentRepository.findByCatalog_Id(id).size();
        if (companies > 0) {
            throw new ConflictException(entry.getName() + " is used by " + companies + (companies == 1 ? " company" : " companies")
                    + ". Remove it from " + (companies == 1 ? "that company" : "those companies") + " first, or archive it instead.");
        }
        catalogRepository.delete(entry);
    }

    /** Adds this standard department to each company that doesn't have it yet. */
    @Transactional
    public AddToCompaniesResult addToCompanies(UUID id, List<UUID> companyIds) {
        DepartmentCatalog entry = requireEntry(id);
        if (!entry.isActive()) {
            throw new BadRequestException(entry.getName() + " is archived. Restore it before adding it to companies.");
        }
        int added = 0;
        int linked = 0;
        int already = 0;
        for (UUID companyId : new LinkedHashSet<>(companyIds)) {
            Company company = companyRepository.findById(companyId)
                    .orElseThrow(() -> ResourceNotFoundException.of("Company", companyId));
            switch (provisioner.addStandard(company, entry)) {
                case ADDED -> added++;
                case LINKED -> linked++;
                case ALREADY_HAD -> already++;
            }
        }
        return new AddToCompaniesResult(added, linked, already);
    }

    /** Removes the company's copy; its people are moved or left unassigned (same rule as any delete). */
    @Transactional
    public void removeFromCompany(UUID id, UUID companyId, UUID moveTo, boolean unassign) {
        Company company = companyRepository.findById(companyId)
                .orElseThrow(() -> ResourceNotFoundException.of("Company", companyId));
        Department department = departmentRepository.findByCompanyAndCatalog_Id(company, id)
                .orElseThrow(() -> new BadRequestException(company.getName() + " doesn't have this department."));
        departmentService.deleteById(department.getId(), moveTo, unassign);
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    private Map<UUID, Integer> memberCounts() {
        Map<UUID, Integer> counts = new HashMap<>();
        for (Object[] row : userRepository.countMembersByDepartment()) {
            counts.put((UUID) row[0], ((Number) row[1]).intValue());
        }
        return counts;
    }

    private static CatalogEntryResponse toResponse(DepartmentCatalog e, List<CatalogCompanyUse> uses) {
        return new CatalogEntryResponse(e.getId().toString(), e.getName(), e.getCode(), e.getDescription(),
                e.isDefaultForNewCompanies(), e.isActive(), e.getSortOrder(), uses,
                uses.stream().mapToInt(CatalogCompanyUse::members).sum());
    }

    private DepartmentCatalog requireEntry(UUID id) {
        return catalogRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Standard department", id));
    }

    private void assertNameFree(String name, UUID self) {
        catalogRepository.findByNameIgnoreCase(name).filter(e -> !e.getId().equals(self)).ifPresent(e -> {
            throw new ConflictException("A standard department called " + e.getName() + " already exists"
                    + (e.isActive() ? "." : " (archived). Restore it instead."));
        });
    }

    private void assertCodeFree(String code, UUID self) {
        if (code == null) {
            return;
        }
        catalogRepository.findByCodeIgnoreCase(code).filter(e -> !e.getId().equals(self)).ifPresent(e -> {
            throw new ConflictException("Code " + code + " is already used by " + e.getName() + ".");
        });
    }

    private static String normalizeCode(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String code = raw.trim().toUpperCase();
        if (!code.matches("[A-Z0-9_-]{1,12}")) {
            throw new BadRequestException("Code must be up to 12 letters, digits, - or _.");
        }
        return code;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
