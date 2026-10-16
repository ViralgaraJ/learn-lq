package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.CompanySeatGrant;
import com.viralgaraj.lms.domain.SeatPackage;
import com.viralgaraj.lms.domain.SeatRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Employee seats: limits, packages, HR requests and what admins granted. */
public final class SeatDtos {

    private SeatDtos() {
    }

    public static final int MAX_LIMIT = 1_000_000;

    /** A company's seats. {@code limit} = {@code baseLimit} + {@code extraSeats}. */
    public record SeatUsage(
            String companyId,
            String companyName,
            int baseLimit,
            /** True when the base is set for this company rather than the platform default. */
            boolean customBase,
            long extraSeats,
            long limit,
            long used,
            long remaining,
            int percent) {
    }

    public record PackageDto(String id, String name, int seats, String priceLabel, String description,
                             boolean active, int sortOrder) {
        public static PackageDto from(SeatPackage p) {
            return new PackageDto(p.getId().toString(), p.getName(), p.getSeats(), p.getPriceLabel(),
                    p.getDescription(), p.isActive(), p.getSortOrder());
        }
    }

    public record PackageInput(
            @NotBlank @Size(max = 80) String name,
            @Min(1) @Max(100_000) int seats,
            @Size(max = 60) String priceLabel,
            @Size(max = 300) String description,
            boolean active,
            @Min(0) @Max(10_000) int sortOrder) {
    }

    public record SeatRequestDto(
            String id,
            String companyId,
            String companyName,
            String packageId,
            String packageName,
            int seats,
            String priceLabel,
            String note,
            String status,
            String requestedByName,
            Instant createdAt,
            String decidedByName,
            Instant decidedAt,
            String decisionNote,
            /** The company's seats right now (admin queue only). */
            SeatUsage usage) {

        public static SeatRequestDto from(SeatRequest r, SeatUsage usage) {
            return new SeatRequestDto(r.getId().toString(), r.getCompany().getId().toString(), r.getCompany().getName(),
                    r.getPackageId() == null ? null : r.getPackageId().toString(), r.getPackageName(), r.getSeats(),
                    r.getPriceLabel(), r.getNote(), r.getStatus().name(), r.getRequestedByName(), r.getCreatedAt(),
                    r.getDecidedByName(), r.getDecidedAt(), r.getDecisionNote(), usage);
        }
    }

    public record GrantDto(String id, String packageName, int seats, String note, String grantedByName,
                           Instant createdAt, boolean fromRequest) {
        public static GrantDto from(CompanySeatGrant g) {
            return new GrantDto(g.getId().toString(), g.getPackageName(), g.getSeats(), g.getNote(),
                    g.getGrantedByName(), g.getCreatedAt(), g.getRequestId() != null);
        }
    }

    /** HR: their company's seats, what they can request, and their requests. */
    public record MySeats(SeatUsage usage, List<PackageDto> packages, List<SeatRequestDto> requests, List<GrantDto> grants) {
    }

    /** Admin: one company's seats in full. */
    public record CompanySeats(SeatUsage usage, List<GrantDto> grants, List<SeatRequestDto> requests) {
    }

    /** Admin: every company's seats, the default, and the request queue. */
    public record SeatOverview(int defaultLimit, List<SeatUsage> companies, List<SeatRequestDto> pending,
                               List<SeatRequestDto> recent, List<PackageDto> packages) {
    }

    public record NewSeatRequest(@NotNull UUID packageId, @Size(max = 1000) String note) {
    }

    public record DecisionInput(@Size(max = 1000) String note) {
    }

    /** {@code limit} null = use the platform default. */
    public record CompanyLimitInput(@Min(0) @Max(MAX_LIMIT) Integer limit) {
    }

    public record DefaultLimitInput(@Min(0) @Max(MAX_LIMIT) int limit) {
    }

    /** Give a company seats directly: a package, or a custom number of seats. */
    public record GrantInput(UUID packageId, @Min(1) @Max(100_000) Integer seats, @Size(max = 1000) String note) {
    }
}
