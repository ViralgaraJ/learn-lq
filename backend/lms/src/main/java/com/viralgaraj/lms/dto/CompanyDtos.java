package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.Company;
import jakarta.validation.constraints.NotBlank;

import java.time.Instant;

/** Company (tenant) request/response payloads. */
public final class CompanyDtos {

    private CompanyDtos() {
    }

    public record CreateCompanyRequest(
            @NotBlank String name,
            String domain,
            String logoUrl) {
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
