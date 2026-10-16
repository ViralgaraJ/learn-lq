package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.common.exception.SeatLimitException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.SeatDtos.SeatUsage;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CompanySeatGrantRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Employee seats. A company's HR may have as many employees (active or invited) as its
 * limit: its base (set per company, else the platform default) plus the seats of the
 * packages it has. Every path that adds an employee asks {@link #reserve} first. Admins
 * aren't limited: they sell the packages.
 */
@Service
@RequiredArgsConstructor
public class SeatService {

    private final CompanyRepository companyRepository;
    private final CompanySeatGrantRepository grantRepository;
    private final UserRepository userRepository;
    private final PlatformSettingsService platformSettingsService;

    public int defaultLimit() {
        return platformSettingsService.current().getDefaultEmployeeLimit();
    }

    @Transactional(readOnly = true)
    public SeatUsage usage(UUID companyId) {
        Company c = companyRepository.findById(companyId).orElseThrow(() -> ResourceNotFoundException.of("Company", companyId));
        return usage(c, grantRepository.sumSeats(c.getId()), userRepository.countSeatsUsed(c.getId()), defaultLimit());
    }

    /** Seats of every company, in a few queries. */
    @Transactional(readOnly = true)
    public List<SeatUsage> usageForAll() {
        Map<UUID, Long> extra = new HashMap<>();
        grantRepository.sumSeatsByCompany().forEach(r -> extra.put((UUID) r[0], ((Number) r[1]).longValue()));
        Map<UUID, Long> used = new HashMap<>();
        userRepository.countSeatsUsedByCompany().forEach(r -> used.put((UUID) r[0], ((Number) r[1]).longValue()));
        int def = defaultLimit();
        return companyRepository.findAll().stream()
                .sorted((a, b) -> a.getName().compareToIgnoreCase(b.getName()))
                .map(c -> usage(c, extra.getOrDefault(c.getId(), 0L), used.getOrDefault(c.getId(), 0L), def))
                .toList();
    }

    static SeatUsage usage(Company c, long extraSeats, long used, int platformDefault) {
        int base = c.getEmployeeLimit() != null ? c.getEmployeeLimit() : platformDefault;
        long limit = base + extraSeats;
        long remaining = Math.max(0, limit - used);
        int percent = limit == 0 ? (used > 0 ? 100 : 0) : (int) Math.min(100, Math.round(used * 100.0 / limit));
        return new SeatUsage(c.getId().toString(), c.getName(), base, c.getEmployeeLimit() != null, extraSeats,
                limit, used, remaining, percent);
    }

    /**
     * Checks that HR may add {@code seats} more employees to the company, holding a lock on
     * the company until the caller's transaction ends so two requests can't both take the
     * last seat. {@code what} completes "Request more seats to …" (e.g. "add an employee").
     */
    @Transactional
    public void reserve(UUID companyId, int seats, String what) {
        if (seats <= 0 || !isLimited()) {
            return;
        }
        Company c = companyRepository.lockById(companyId).orElseThrow(() -> ResourceNotFoundException.of("Company", companyId));
        SeatUsage u = usage(c, grantRepository.sumSeats(c.getId()), userRepository.countSeatsUsed(c.getId()), defaultLimit());
        if (u.used() + seats <= u.limit()) {
            return;
        }
        if (u.remaining() == 0) {
            throw new SeatLimitException("Your company is using all " + u.limit() + " of its employee seats. "
                    + "Request more seats to " + what + ".");
        }
        throw new SeatLimitException("To " + what + " you need " + seats + " seats, but your company has only "
                + u.remaining() + " left (" + u.used() + " of " + u.limit() + " used). Request more seats first.");
    }

    /** Only HR is held to the limit. */
    private static boolean isLimited() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof AuthPrincipal p && p.role() == Role.HR;
    }
}
