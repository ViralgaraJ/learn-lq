package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.Company;
import jakarta.validation.constraints.NotBlank;

import java.time.Instant;

/** Company (tenant) request/response payloads. */
public final class CompanyDtos {

    private CompanyDtos() {
    }

    /**
     * {@code catalogIds}: standard departments to create with the company;
     * {@code customDepartments}: names of company-only departments. Both optional.
     */
    public record CreateCompanyRequest(
            @NotBlank String name,
            String domain,
            String logoUrl,
            @jakarta.validation.constraints.Size(max = 100) java.util.List<java.util.UUID> catalogIds,
            @jakarta.validation.constraints.Size(max = 50) java.util.List<String> customDepartments,
            /** Courses the company gets access to straight away (slugs). */
            @jakarta.validation.constraints.Size(max = 500) java.util.List<String> courseSlugs) {

        public CreateCompanyRequest(String name, String domain, String logoUrl) {
            this(name, domain, logoUrl, null, null, null);
        }

        public CreateCompanyRequest(String name, String domain, String logoUrl,
                                    java.util.List<java.util.UUID> catalogIds, java.util.List<String> customDepartments) {
            this(name, domain, logoUrl, catalogIds, customDepartments, null);
        }
    }

    public record UpdateCompanyRequest(
            String name,
            String domain,
            String logoUrl,
            Boolean active) {
    }

    /** Minimal, public-safe listing for the self-registration company picker — no domain/logo. */
    public record CompanyOptionResponse(String id, String name) {

        public static CompanyOptionResponse from(Company c) {
            return new CompanyOptionResponse(c.getId().toString(), c.getName());
        }
    }

    public record CompanyResponse(
            String id,
            String name,
            String domain,
            String logoUrl,
            boolean active,
            Instant createdAt) {

        public static CompanyResponse from(Company c) {
            return new CompanyResponse(
                    c.getId().toString(),
                    c.getName(),
                    c.getDomain(),
                    c.getLogoUrl(),
                    c.isActive(),
                    c.getCreatedAt());
        }
    }
}
