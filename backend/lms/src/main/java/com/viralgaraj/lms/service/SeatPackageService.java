package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.CompanySeatGrant;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.domain.SeatPackage;
import com.viralgaraj.lms.domain.SeatRequest;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SeatRequestStatus;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.SeatDtos.CompanySeats;
import com.viralgaraj.lms.dto.SeatDtos.GrantDto;
import com.viralgaraj.lms.dto.SeatDtos.GrantInput;
import com.viralgaraj.lms.dto.SeatDtos.MySeats;
import com.viralgaraj.lms.dto.SeatDtos.PackageDto;
import com.viralgaraj.lms.dto.SeatDtos.PackageInput;
import com.viralgaraj.lms.dto.SeatDtos.SeatOverview;
import com.viralgaraj.lms.dto.SeatDtos.SeatRequestDto;
import com.viralgaraj.lms.dto.SeatDtos.SeatUsage;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CompanySeatGrantRepository;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import com.viralgaraj.lms.repository.SeatPackageRepository;
import com.viralgaraj.lms.repository.SeatRequestRepository;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Seat packages and requests. HR asks for a package; admins approve it (adding the
 * seats to the company), reject it, or give seats directly. Payment happens outside
 * the app: approving is the admin's confirmation that it's settled.
 */
@Service
@RequiredArgsConstructor
public class SeatPackageService {

    private final SeatPackageRepository packageRepository;
    private final SeatRequestRepository requestRepository;
    private final CompanySeatGrantRepository grantRepository;
    private final CompanyRepository companyRepository;
    private final UserRepository userRepository;
    private final PlatformSettingsRepository settingsRepository;
    private final PlatformSettingsService platformSettingsService;
    private final SeatService seatService;
    private final EmailService emailService;
    private final AuditService auditService;

    // ─── HR ──────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public MySeats mine(UUID companyId) {
        return new MySeats(seatService.usage(companyId),
                packageRepository.findByActiveTrueOrderBySortOrderAscSeatsAsc().stream().map(PackageDto::from).toList(),
                requestRepository.findTop20ByCompany_IdOrderByCreatedAtDesc(companyId).stream()
                        .map(r -> SeatRequestDto.from(r, null)).toList(),
                grantRepository.findByCompanyIdOrderByCreatedAtDesc(companyId).stream().map(GrantDto::from).toList());
    }

    /** HR asks for a package. One open request per company at a time. */
    @Transactional
    public SeatRequestDto request(UUID hrId, UUID packageId, String note) {
        User hr = user(hrId);
        Company company = hr.getCompany();
        SeatPackage pkg = packageRepository.findById(packageId)
                .filter(SeatPackage::isActive)
                .orElseThrow(() -> new BadRequestException("That package isn't available any more. Pick another one."));
        if (requestRepository.findFirstByCompany_IdAndStatus(company.getId(), SeatRequestStatus.PENDING).isPresent()) {
            throw new ConflictException("Your company already has a request waiting for an admin. "
                    + "Cancel it first if you want a different package.");
        }
        SeatRequest r = requestRepository.save(SeatRequest.builder()
                .company(company)
                .packageId(pkg.getId())
                .packageName(pkg.getName())
                .seats(pkg.getSeats())
                .priceLabel(pkg.getPriceLabel())
                .note(blankToNull(note))
                .requestedBy(hr.getId())
                .requestedByName(hr.getFullName())
                .build());
        SeatUsage usage = seatService.usage(company.getId());
        auditService.record(AuditAction.SEATS_REQUESTED, new AuditService.Target("SEAT_REQUEST", r.getId(), pkg.getName()),
                "Asked for the " + pkg.getName() + " package (+" + pkg.getSeats() + " employees)",
                AuditService.Details.create().change("Seats in use", null, usage.used() + " of " + usage.limit()));
        EmailTemplates.Rendered mail = EmailTemplates.seatRequested(company.getName(), hr.getFullName(), pkg.getName(),
                pkg.getSeats(), pkg.getPriceLabel(), r.getNote(), usage.used(), usage.limit(),
                emailService.frontendUrl() + "/dashboard/admin/seats");
        userRepository.findByRoleAndStatus(Role.ADMIN, UserStatus.ACTIVE)
                .forEach(a -> emailService.queue(a.getEmail(), mail.subject(), mail.html(), "seat request"));
        return SeatRequestDto.from(r, null);
    }

    @Transactional
    public SeatRequestDto cancel(UUID hrId, UUID requestId) {
        User hr = user(hrId);
        SeatRequest r = find(requestId);
        if (!r.getCompany().getId().equals(hr.getCompany().getId())) {
            throw ResourceNotFoundException.of("Seat request", requestId);
        }
        if (r.getStatus() != SeatRequestStatus.PENDING) {
            throw new ConflictException("This request has already been handled.");
        }
        r.setStatus(SeatRequestStatus.CANCELLED);
        r.setDecidedAt(Instant.now());
        r.setDecidedBy(hr.getId());
        r.setDecidedByName(hr.getFullName());
        auditService.record(AuditAction.SEAT_REQUEST_CANCELLED, new AuditService.Target("SEAT_REQUEST", r.getId(), r.getPackageName()),
                "Cancelled their request for the " + r.getPackageName() + " package", null);
        return SeatRequestDto.from(r, null);
    }

    // ─── Admin ───────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public SeatOverview overview() {
        List<SeatUsage> companies = seatService.usageForAll();
        Map<String, SeatUsage> byId = new HashMap<>();
        companies.forEach(u -> byId.put(u.companyId(), u));
        return new SeatOverview(
                seatService.defaultLimit(),
                companies,
                requestRepository.findByStatusOrderByCreatedAtAsc(SeatRequestStatus.PENDING).stream()
                        .map(r -> SeatRequestDto.from(r, byId.get(r.getCompany().getId().toString()))).toList(),
                requestRepository.findTop100ByStatusNotOrderByCreatedAtDesc(SeatRequestStatus.PENDING).stream()
                        .map(r -> SeatRequestDto.from(r, null)).toList(),
                packageRepository.findAllByOrderBySortOrderAscSeatsAsc().stream().map(PackageDto::from).toList());
    }

    @Transactional(readOnly = true)
    public long pendingCount() {
        return requestRepository.countByStatus(SeatRequestStatus.PENDING);
    }

    @Transactional(readOnly = true)
    public CompanySeats company(UUID companyId) {
        return new CompanySeats(seatService.usage(companyId),
                grantRepository.findByCompanyIdOrderByCreatedAtDesc(companyId).stream().map(GrantDto::from).toList(),
                requestRepository.findTop20ByCompany_IdOrderByCreatedAtDesc(companyId).stream()
                        .map(r -> SeatRequestDto.from(r, null)).toList());
    }

    @Transactional
    public SeatRequestDto approve(UUID requestId, UUID adminId, String note) {
        SeatRequest r = pending(requestId);
        User admin = user(adminId);
        r.setStatus(SeatRequestStatus.APPROVED);
        decide(r, admin, note);
        grantRepository.save(CompanySeatGrant.builder()
                .companyId(r.getCompany().getId())
                .packageId(r.getPackageId())
                .packageName(r.getPackageName())
                .seats(r.getSeats())
                .requestId(r.getId())
                .note(r.getDecisionNote())
                .grantedBy(admin.getId())
                .grantedByName(admin.getFullName())
                .build());
        SeatUsage usage = seatService.usage(r.getCompany().getId());
        notifyRequester(r, true, usage.limit());
        return SeatRequestDto.from(r, usage);
    }

    @Transactional
    public SeatRequestDto reject(UUID requestId, UUID adminId, String note) {
        SeatRequest r = pending(requestId);
        r.setStatus(SeatRequestStatus.REJECTED);
        decide(r, user(adminId), note);
        SeatUsage usage = seatService.usage(r.getCompany().getId());
        notifyRequester(r, false, usage.limit());
        return SeatRequestDto.from(r, usage);
    }

    /** Admin gives a company seats without a request: a package, or a custom number. */
    @Transactional
    public CompanySeats grant(UUID companyId, UUID adminId, GrantInput input) {
        Company company = company(companyId, true);
        User admin = user(adminId);
        String name;
        int seats;
        UUID packageId = null;
        if (input.packageId() != null) {
            SeatPackage pkg = packageRepository.findById(input.packageId())
                    .orElseThrow(() -> ResourceNotFoundException.of("Package", input.packageId()));
            name = pkg.getName();
            seats = pkg.getSeats();
            packageId = pkg.getId();
        } else if (input.seats() != null) {
            name = "Custom seats";
            seats = input.seats();
        } else {
            throw new BadRequestException("Choose a package or enter a number of seats.");
        }
        grantRepository.save(CompanySeatGrant.builder()
                .companyId(company.getId())
                .packageId(packageId)
                .packageName(name)
                .seats(seats)
                .note(blankToNull(input.note()))
                .grantedBy(admin.getId())
                .grantedByName(admin.getFullName())
                .build());
        return company(company.getId());
    }

    /** Removes seats given by mistake. Employees already added stay; HR just can't add more until under the limit. */
    @Transactional
    public CompanySeats removeGrant(UUID grantId) {
        CompanySeatGrant g = grantRepository.findById(grantId).orElseThrow(() -> ResourceNotFoundException.of("Grant", grantId));
        grantRepository.delete(g);
        return company(g.getCompanyId());
    }

    @Transactional
    public CompanySeats setCompanyLimit(UUID companyId, Integer limit) {
        Company company = company(companyId, true);
        company.setEmployeeLimit(limit);
        return company(company.getId());
    }

    @Transactional
    public int setDefaultLimit(int limit, UUID adminId) {
        PlatformSettings settings = platformSettingsService.current();
        settings.setDefaultEmployeeLimit(limit);
        settings.setUpdatedAt(Instant.now());
        userRepository.findById(adminId).ifPresent(settings::setUpdatedBy);
        settingsRepository.save(settings);
        return limit;
    }

    @Transactional
    public PackageDto createPackage(PackageInput in) {
        return PackageDto.from(packageRepository.save(apply(new SeatPackage(), in)));
    }

    @Transactional
    public PackageDto updatePackage(UUID id, PackageInput in) {
        SeatPackage p = packageRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Package", id));
        return PackageDto.from(apply(p, in));
    }

    /** Requests and grants keep the package's name and seats, so deleting one leaves history intact. */
    @Transactional
    public void deletePackage(UUID id) {
        SeatPackage p = packageRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Package", id));
        packageRepository.delete(p);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    /** A description that only restates the seats ("Room for 25 more employees."): the screen says that from the number. */
    private static final java.util.regex.Pattern SEATS_ONLY =
            java.util.regex.Pattern.compile("(?i)^\\s*room for [\\d,]+ more employees?\\.?\\s*$");

    /**
     * The admin's own note, or null. The "Room for N more employees" line is generated from the
     * seat number (S3), so a description that only says that isn't stored: it went stale when seats changed.
     */
    static String packageNote(String description) {
        String d = blankToNull(description);
        return d == null || SEATS_ONLY.matcher(d).matches() ? null : d;
    }

    private static SeatPackage apply(SeatPackage p, PackageInput in) {
        p.setName(in.name().trim());
        p.setSeats(in.seats());
        p.setPriceLabel(blankToNull(in.priceLabel()));
        p.setDescription(packageNote(in.description()));
        p.setActive(in.active());
        p.setSortOrder(in.sortOrder());
        return p;
    }

    private void decide(SeatRequest r, User admin, String note) {
        r.setDecidedAt(Instant.now());
        r.setDecidedBy(admin.getId());
        r.setDecidedByName(admin.getFullName());
        r.setDecisionNote(blankToNull(note));
    }

    private void notifyRequester(SeatRequest r, boolean approved, long newLimit) {
        if (r.getRequestedBy() == null) {
            return;
        }
        userRepository.findById(r.getRequestedBy()).ifPresent(hr -> {
            EmailTemplates.Rendered mail = EmailTemplates.seatDecision(hr.getFullName(), r.getPackageName(), r.getSeats(),
                    approved, r.getDecisionNote(), newLimit, emailService.frontendUrl() + "/dashboard/hr/employees");
            emailService.queue(hr.getEmail(), mail.subject(), mail.html(), "seat decision");
        });
    }

    private SeatRequest pending(UUID id) {
        SeatRequest r = find(id);
        if (r.getStatus() != SeatRequestStatus.PENDING) {
            throw new ConflictException("This request has already been handled.");
        }
        return r;
    }

    private SeatRequest find(UUID id) {
        return requestRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Seat request", id));
    }

    private Company company(UUID id, boolean lock) {
        return (lock ? companyRepository.lockById(id) : companyRepository.findById(id))
                .orElseThrow(() -> ResourceNotFoundException.of("Company", id));
    }

    private User user(UUID id) {
        return userRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
