package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.SessionDtos.CompanySessionPolicy;
import com.viralgaraj.lms.dto.SessionDtos.CompanySessionPolicyResponse;
import com.viralgaraj.lms.dto.SessionDtos.PlatformSessionPolicy;
import com.viralgaraj.lms.dto.SessionDtos.SessionResponse;
import com.viralgaraj.lms.dto.SessionDtos.UpdateDeviceLimitRequest;
import com.viralgaraj.lms.dto.SessionDtos.UserSessionsResponse;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.SessionAdminService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Signed-in devices: your own, a user's (admin / HR), and the device policy (admin). */
@RestController
@RequestMapping("/sessions")
@RequiredArgsConstructor
public class SessionController {

    private final SessionAdminService service;

    // ── Your devices (any signed-in user) ────────────────────────────────────

    @GetMapping("/me")
    public List<SessionResponse> mySessions() {
        return service.mySessions(SecurityUtils.currentPrincipal());
    }

    /** Cheap liveness check: the JWT filter already answers 401 if this device was signed out. */
    @GetMapping("/me/ping")
    public ResponseEntity<Void> ping() {
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/me/{sessionId}")
    public ResponseEntity<Void> signOutMySession(@PathVariable UUID sessionId) {
        service.signOutMySession(SecurityUtils.currentPrincipal(), sessionId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/me/sign-out-others")
    public Map<String, Integer> signOutOthers() {
        AuthPrincipal me = SecurityUtils.currentPrincipal();
        return Map.of("signedOut", service.signOutMyOtherSessions(me));
    }

    // ── A user's devices (admin: anyone; HR: employees of their company) ─────

    @GetMapping("/users/{userId}")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public UserSessionsResponse userSessions(@PathVariable UUID userId) {
        return service.userSessions(userId);
    }

    @DeleteMapping("/users/{userId}/{sessionId}")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public ResponseEntity<Void> signOutUserSession(@PathVariable UUID userId, @PathVariable UUID sessionId) {
        service.signOutUserSession(userId, sessionId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/users/{userId}")
    @PreAuthorize("hasAnyRole('HR','ADMIN')")
    public Map<String, Integer> signOutAllUserSessions(@PathVariable UUID userId) {
        return Map.of("signedOut", service.signOutAllUserSessions(userId));
    }

    @PutMapping("/users/{userId}/device-limit")
    @PreAuthorize("hasRole('ADMIN')")
    public UserSessionsResponse setDeviceLimit(@PathVariable UUID userId, @Valid @RequestBody UpdateDeviceLimitRequest req) {
        return service.setDeviceLimit(userId, req.maxDevicesOverride());
    }

    // ── Policy (admin) ───────────────────────────────────────────────────────

    @GetMapping("/policy")
    @PreAuthorize("hasRole('ADMIN')")
    public PlatformSessionPolicy platformPolicy() {
        return service.platformPolicy();
    }

    @PutMapping("/policy")
    @PreAuthorize("hasRole('ADMIN')")
    public PlatformSessionPolicy updatePlatformPolicy(@Valid @RequestBody PlatformSessionPolicy req) {
        return service.updatePlatformPolicy(req, SecurityUtils.currentPrincipal().userId());
    }

    @GetMapping("/policy/companies/{companyId}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySessionPolicyResponse companyPolicy(@PathVariable UUID companyId) {
        return service.companyPolicy(companyId);
    }

    @PutMapping("/policy/companies/{companyId}")
    @PreAuthorize("hasRole('ADMIN')")
    public CompanySessionPolicyResponse updateCompanyPolicy(@PathVariable UUID companyId,
                                                            @Valid @RequestBody CompanySessionPolicy req) {
        return service.updateCompanyPolicy(companyId, req);
    }
}
