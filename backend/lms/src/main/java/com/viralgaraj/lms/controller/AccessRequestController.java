package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.UserDtos.UserResponse;
import com.viralgaraj.lms.service.AccessRequestService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Pending self-registrations awaiting approval: ADMIN (all companies) and HR (own company). */
@RestController
@RequestMapping("/access-requests")
@PreAuthorize("hasAnyRole('HR','ADMIN')")
@RequiredArgsConstructor
public class AccessRequestController {

    private final AccessRequestService accessRequestService;

    @GetMapping
    public List<UserResponse> list(@RequestParam(required = false) UUID companyId) {
        return accessRequestService.list(companyId);
    }

    @GetMapping("/count")
    public Map<String, Integer> count(@RequestParam(required = false) UUID companyId) {
        return Map.of("count", accessRequestService.list(companyId).size());
    }

    @PostMapping("/{id}/approve")
    public UserResponse approve(@PathVariable UUID id) {
        return accessRequestService.approve(id);
    }

    @PostMapping("/{id}/reject")
    public UserResponse reject(@PathVariable UUID id) {
        return accessRequestService.reject(id);
    }
}
