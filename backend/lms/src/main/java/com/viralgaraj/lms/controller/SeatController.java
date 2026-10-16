package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.SeatDtos.CompanyLimitInput;
import com.viralgaraj.lms.dto.SeatDtos.CompanySeats;
import com.viralgaraj.lms.dto.SeatDtos.DecisionInput;
import com.viralgaraj.lms.dto.SeatDtos.DefaultLimitInput;
import com.viralgaraj.lms.dto.SeatDtos.GrantInput;
import com.viralgaraj.lms.dto.SeatDtos.MySeats;
import com.viralgaraj.lms.dto.SeatDtos.NewSeatRequest;
import com.viralgaraj.lms.dto.SeatDtos.PackageDto;
import com.viralgaraj.lms.dto.SeatDtos.PackageInput;
import com.viralgaraj.lms.dto.SeatDtos.SeatOverview;
import com.viralgaraj.lms.dto.SeatDtos.SeatRequestDto;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.SeatPackageService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

/** Employee seats: HR sees its company's seats and asks for packages; admins manage everything. */
@RestController
@RequestMapping("/seats")
@RequiredArgsConstructor
public class SeatController {

    private final SeatPackageService seatPackageService;

    // ─── HR ──────────────────────────────────────────────────────────────────

    @GetMapping("/mine")
    @PreAuthorize("hasRole('HR')")
    public MySeats mine() {
        return seatPackageService.mine(SecurityUtils.currentPrincipal().companyId());
    }

    @PostMapping("/requests")
    @PreAuthorize("hasRole('HR')")
    public ResponseEntity<SeatRequestDto> request(@Valid @RequestBody NewSeatRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(seatPackageService.request(me(), req.packageId(), req.note()));
    }

    @PostMapping("/requests/{id}/cancel")
    @PreAuthorize("hasRole('HR')")
    public SeatRequestDto cancel(@PathVariable UUID id) {
        return seatPackageService.cancel(me(), id);
    }

    // ─── Admin ───────────────────────────────────────────────────────────────

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public SeatOverview overview() {
        return seatPackageService.overview();
    }

    @GetMapping("/requests/pending-count")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Long> pendingCount() {
        return Map.of("count", seatPackageService.pendingCount());
    }

    @PostMapping("/requests/{id}/approve")
    @PreAuthorize("hasRole('ADMIN')")
    public SeatRequestDto approve(@PathVariable UUID id, @Valid @RequestBody(required = false) DecisionInput in) {
        return seatPackageService.approve(id, me(), in == null ? null : in.note());
    }

    @PostMapping("/requests/{id}/reject")
    @PreAuthorize("hasRole('ADMIN')")
    public SeatRequestDto reject(@PathVariable UUID id, @Valid @RequestBody(required = false) DecisionInput in) {
        return seatPackageService.reject(id, me(), in == null ? null : in.note());
    }

    @GetMapping("/companies/{companyId}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySeats company(@PathVariable UUID companyId) {
        return seatPackageService.company(companyId);
    }

    @PutMapping("/companies/{companyId}/limit")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySeats setCompanyLimit(@PathVariable UUID companyId, @Valid @RequestBody CompanyLimitInput in) {
        return seatPackageService.setCompanyLimit(companyId, in.limit());
    }

    @PostMapping("/companies/{companyId}/grants")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySeats grant(@PathVariable UUID companyId, @Valid @RequestBody GrantInput in) {
        return seatPackageService.grant(companyId, me(), in);
    }

    @DeleteMapping("/grants/{grantId}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySeats removeGrant(@PathVariable UUID grantId) {
        return seatPackageService.removeGrant(grantId);
    }

    @PutMapping("/default-limit")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Integer> setDefaultLimit(@Valid @RequestBody DefaultLimitInput in) {
        return Map.of("limit", seatPackageService.setDefaultLimit(in.limit(), me()));
    }

    @PostMapping("/packages")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<PackageDto> createPackage(@Valid @RequestBody PackageInput in) {
        return ResponseEntity.status(HttpStatus.CREATED).body(seatPackageService.createPackage(in));
    }

    @PutMapping("/packages/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public PackageDto updatePackage(@PathVariable UUID id, @Valid @RequestBody PackageInput in) {
        return seatPackageService.updatePackage(id, in);
    }

    @DeleteMapping("/packages/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deletePackage(@PathVariable UUID id) {
        seatPackageService.deletePackage(id);
        return ResponseEntity.noContent().build();
    }

    private static UUID me() {
        return SecurityUtils.currentPrincipal().userId();
    }
}
