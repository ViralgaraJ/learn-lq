package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class DepartmentDtos {

    private DepartmentDtos() {
    }

    public record CreateDepartmentRequest(@NotBlank @Size(min = 2, max = 60) String name) {
    }

    public record RenameDepartmentRequest(@NotBlank @Size(min = 2, max = 60) String name) {
    }

    /** One department with its headcount (admin management view). */
    public record DepartmentDetail(
            String id,
            String name,
            String companyId,
            String companyName,
            /** Everyone assigned to it (any role). */
            int members,
            /** Just the employees among them. */
            int employees,
            Instant createdAt,
            /** The catalogue entry this is a copy of; null for a company-only department. */
            String catalogId,
            /** The catalogue name (may differ if the company renamed its copy). */
            String standardName) {
    }

    /** Where one catalogue department is in use. */
    public record CatalogCompanyUse(
            String companyId,
            String companyName,
            String departmentId,
            /** The company's own name for it (differs from the catalogue if renamed locally). */
            String localName,
            int members) {
    }

    public record CatalogEntryResponse(
            String id,
            String name,
            String code,
            String description,
            boolean isDefault,
            boolean active,
            int sortOrder,
            List<CatalogCompanyUse> companies,
            int totalMembers) {
    }

    /** Create/update a catalogue entry. On update, null fields are left unchanged. */
    public record CatalogEntryRequest(
            @Size(min = 2, max = 60) String name,
            @Size(max = 12) String code,
            @Size(max = 200) String description,
            Boolean isDefault,
            Boolean active,
            Integer sortOrder) {
    }

    public record AddToCompaniesRequest(@NotNull @Size(min = 1, max = 500) List<UUID> companyIds) {
    }

    /**
     * {@code added}: new departments created; {@code linked}: a company already had a
     * same-named department of its own, which is now linked instead of duplicated;
     * {@code alreadyHad}: nothing to do.
     */
    public record AddToCompaniesResult(int added, int linked, int alreadyHad) {
    }
}
