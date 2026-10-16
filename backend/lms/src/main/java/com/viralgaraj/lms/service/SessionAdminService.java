package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.UserSession;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.dto.SessionDtos.CompanySessionPolicy;
import com.viralgaraj.lms.dto.SessionDtos.CompanySessionPolicyResponse;
import com.viralgaraj.lms.dto.SessionDtos.EffectivePolicyResponse;
import com.viralgaraj.lms.dto.SessionDtos.PlatformSessionPolicy;
import com.viralgaraj.lms.dto.SessionDtos.SessionResponse;
import com.viralgaraj.lms.dto.SessionDtos.UserSessionsResponse;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.UserSessionRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.security.SecurityUtils;
import com.viralgaraj.lms.service.SessionPolicyService.SessionPolicy;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The "Your devices" page, the admin/HR device view, and the device-policy
 * settings. HR may see and sign out employees of their own company; the policy
 * itself (platform, company and per-user limits) is admin-only.
 */
@Service
@RequiredArgsConstructor
public class SessionAdminService {

    private final SessionService sessionService;
    private final SessionPolicyService policyService;
    private final UserSessionRepository sessionRepository;
    private final UserRepository userRepository;
    private final CompanyRepository companyRepository;
    private final PlatformSettingsRepository platformSettingsRepository;
    private final PlatformSettingsService platformSettingsService;
    private final AuditService auditService;

    // ── Own devices ──────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<SessionResponse> mySessions(AuthPrincipal me) {
        return sessionService.list(me.userId(), me.sessionId());
    }

    @Transactional
    public void signOutMySession(AuthPrincipal me, UUID sessionId) {
        UserSession session = sessionOf(me.userId(), sessionId);
        sessionService.revoke(session, sessionId.equals(me.sessionId())
                ? SessionRevokeReason.LOGOUT : SessionRevokeReason.SIGNED_OUT_ELSEWHERE, me.userId());
        if (!sessionId.equals(me.sessionId())) {
            auditService.record(AuditAction.OWN_DEVICES_SIGNED_OUT, null,
                    "Signed out their own " + session.getDeviceLabel(), null);
        }
    }

    @Transactional
    public int signOutMyOtherSessions(AuthPrincipal me) {
        User user = requireUser(me.userId());
        int n = sessionService.revokeAllForUser(user, SessionRevokeReason.SIGNED_OUT_ELSEWHERE, me.userId(),
                me.sessionId());
        if (n > 0) {
            auditService.record(AuditAction.OWN_DEVICES_SIGNED_OUT, null,
                    "Signed out " + n + " of their other device" + (n == 1 ? "" : "s"), null);
        }
        return n;
    }

    // ── Admin / HR view of a user ────────────────────────────────────────────

    @Transactional(readOnly = true)
    public UserSessionsResponse userSessions(UUID userId) {
        User user = requireManageable(userId);
        return new UserSessionsResponse(user.getId().toString(), user.getFullName(), user.getRole().name(),
                user.getMaxDevicesOverride(), toResponse(policyService.effective(user)),
                sessionService.list(userId, null), sessionService.events(userId));
    }

    @Transactional
    public void signOutUserSession(UUID userId, UUID sessionId) {
        User user = requireManageable(userId);
        UserSession session = sessionOf(userId, sessionId);
        sessionService.revoke(session, SessionRevokeReason.ADMIN, SecurityUtils.currentPrincipal().userId());
        auditService.record(AuditAction.DEVICE_SIGNED_OUT, AuditService.Target.employee(user),
                "Signed " + user.getFullName() + " out of " + session.getDeviceLabel(),
                AuditService.Details.create().item(session.getDeviceLabel()
                        + (session.getIp() != null ? " · " + session.getIp() : "")));
    }

    @Transactional
    public int signOutAllUserSessions(UUID userId) {
        User user = requireManageable(userId);
        int n = sessionService.revokeAllForUser(user, SessionRevokeReason.ADMIN,
                SecurityUtils.currentPrincipal().userId(), null);
        if (n > 0) {
            auditService.record(AuditAction.ALL_DEVICES_SIGNED_OUT, AuditService.Target.employee(user),
                    "Signed " + user.getFullName() + " out of " + (n == 1 ? "their only device" : "all " + n + " devices"), null);
        }
        return n;
    }

    /** Admin only (enforced by the controller). {@code null} clears the exception. */
    @Transactional
    public UserSessionsResponse setDeviceLimit(UUID userId, Integer maxDevicesOverride) {
        User user = requireUser(userId);
        user.setMaxDevicesOverride(maxDevicesOverride);
        return userSessions(userId);
    }

    // ── Policy (admin only) ──────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public PlatformSessionPolicy platformPolicy() {
        return toPolicy(platformSettingsService.current());
    }

    @Transactional
    public PlatformSessionPolicy updatePlatformPolicy(PlatformSessionPolicy req, UUID actorId) {
        PlatformSettings s = platformSettingsRepository.findById(PlatformSettings.ID)
                .orElseGet(() -> PlatformSettings.builder().build());
        s.setEmployeeMaxDevices(req.employeeMaxDevices());
        s.setHrMaxDevices(req.hrMaxDevices());
        s.setAdminMaxDevices(req.adminMaxDevices());
        s.setSessionLimitMode(parseMode(req.limitMode()));
        s.setSessionLifetimeHours(req.lifetimeHours());
        s.setUpdatedAt(Instant.now());
        if (actorId != null) {
            userRepository.findById(actorId).ifPresent(s::setUpdatedBy);
        }
        return toPolicy(platformSettingsRepository.save(s));
    }

    @Transactional(readOnly = true)
    public CompanySessionPolicyResponse companyPolicy(UUID companyId) {
        Company c = requireCompany(companyId);
        return new CompanySessionPolicyResponse(c.getId().toString(), overridesOf(c), platformPolicy());
    }

    @Transactional
    public CompanySessionPolicyResponse updateCompanyPolicy(UUID companyId, CompanySessionPolicy req) {
        Company c = requireCompany(companyId);
        c.setEmployeeMaxDevices(req.employeeMaxDevices());
        c.setHrMaxDevices(req.hrMaxDevices());
        c.setSessionLimitMode(req.limitMode() == null || req.limitMode().isBlank() ? null : parseMode(req.limitMode()));
        return new CompanySessionPolicyResponse(c.getId().toString(), overridesOf(c), platformPolicy());
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    /** Admins manage anyone; HR only employees of their own company. */
    private User requireManageable(UUID userId) {
        User user = requireUser(userId);
        AuthPrincipal me = SecurityUtils.currentPrincipal();
        if (me.role() == Role.ADMIN) {
            return user;
        }
        boolean sameCompany = user.getCompany() != null && user.getCompany().getId().equals(me.companyId());
        if (me.role() != Role.HR || !sameCompany || user.getRole() != Role.EMPLOYEE) {
            throw new AccessDeniedException("You can only manage devices of employees in your company.");
        }
        return user;
    }

    private UserSession sessionOf(UUID userId, UUID sessionId) {
        UserSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> ResourceNotFoundException.of("Session", sessionId));
        if (!session.getUser().getId().equals(userId)) {
            throw ResourceNotFoundException.of("Session", sessionId);
        }
        return session;
    }

    private User requireUser(UUID id) {
        return userRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("User", id));
    }

    private Company requireCompany(UUID id) {
        return companyRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Company", id));
    }

    private static SessionLimitMode parseMode(String value) {
        try {
            return SessionLimitMode.valueOf(value.trim().toUpperCase());
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new BadRequestException("limitMode must be SIGN_OUT_OLDEST or BLOCK_NEW");
        }
    }

    private static PlatformSessionPolicy toPolicy(PlatformSettings s) {
        return new PlatformSessionPolicy(s.getEmployeeMaxDevices(), s.getHrMaxDevices(), s.getAdminMaxDevices(),
                s.getSessionLimitMode().name(), s.getSessionLifetimeHours());
    }

    private static CompanySessionPolicy overridesOf(Company c) {
        return new CompanySessionPolicy(c.getEmployeeMaxDevices(), c.getHrMaxDevices(),
                c.getSessionLimitMode() != null ? c.getSessionLimitMode().name() : null);
    }

    private static EffectivePolicyResponse toResponse(SessionPolicy p) {
        return new EffectivePolicyResponse(p.maxDevices(), p.mode().name(), p.lifetimeHours(), p.maxDevicesSource());
    }
}
