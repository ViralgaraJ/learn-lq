package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.common.exception.UnauthorizedException;
import com.viralgaraj.lms.dto.AuthDtos.*;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.service.AuthService;
import com.viralgaraj.lms.service.LoginThrottle;
import com.viralgaraj.lms.service.PasswordResetRateLimiter;
import com.viralgaraj.lms.service.RegisterRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final RegisterRateLimiter registerRateLimiter;
    private final PasswordResetRateLimiter passwordResetRateLimiter;
    private final InternalCallGuard internalCallGuard;
    private final LoginThrottle loginThrottle;
    private final com.viralgaraj.lms.service.PlatformSettingsService platformSettingsService;
    private final com.viralgaraj.lms.service.CompanyService companyService;
    private final com.viralgaraj.lms.service.DepartmentService departmentService;

    @PostMapping("/login")
    public AuthResultResponse login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        String client = clientKey(http);
        loginThrottle.check(req.email(), client);
        try {
            AuthResultResponse result = authService.login(req, clientUserAgent(http), client);
            if (result.mfa() == null) {
                // An admin's password step isn't a finished sign-in: the count resets after the code.
                loginThrottle.recordSuccess(req.email());
            }
            return result;
        } catch (UnauthorizedException wrongCredentials) {
            loginThrottle.recordFailure(req.email(), client);
            throw wrongCredentials;
        }
    }

    /** Public: lets the sign-up page say up front whether self-registration is open. */
    @GetMapping("/registration-status")
    public java.util.Map<String, Boolean> registrationStatus() {
        return java.util.Map.of("selfRegistrationEnabled", platformSettingsService.selfRegistrationEnabled());
    }

    /** Public: the company picker on the sign-up form — active companies, name and id only. */
    @GetMapping("/registration-companies")
    public java.util.List<com.viralgaraj.lms.dto.CompanyDtos.CompanyOptionResponse> registrationCompanies() {
        return companyService.listActiveOptions();
    }

    /** Public: the department picker on the sign-up form — one active company's department names. */
    @GetMapping("/registration-departments")
    public java.util.List<String> registrationDepartments(@RequestParam java.util.UUID companyId) {
        return departmentService.listForRegistration(companyId);
    }

    @PostMapping("/register")
    public ResponseEntity<Void> register(@Valid @RequestBody RegisterRequest req, HttpServletRequest http) {
        registerRateLimiter.check(clientKey(http));
        authService.register(req);
        return ResponseEntity.noContent().build();
    }

    /**
     * The browser's User-Agent. Sign-in calls come from the Next.js server, whose own
     * User-Agent is meaningless here, so it forwards the browser's as X-Client-User-Agent.
     */
    private static String clientUserAgent(HttpServletRequest http) {
        String forwarded = http.getHeader("X-Client-User-Agent");
        return forwarded != null && !forwarded.isBlank() ? forwarded : http.getHeader("User-Agent");
    }

    /** Client IP, honouring X-Forwarded-For when the frontend proxy sets it. */
    private static String clientKey(HttpServletRequest http) {
        String forwarded = http.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return http.getRemoteAddr();
    }

    /**
     * Called only by the frontend server after the identity provider has verified the user,
     * so it must prove it is that server: it trusts the email it is given.
     */
    @PostMapping("/oauth-callback")
    public AuthResultResponse oauthCallback(@Valid @RequestBody OAuthCallbackRequest req, HttpServletRequest http) {
        internalCallGuard.assertInternal(http);
        return authService.oauthCallback(req, clientUserAgent(http), clientKey(http));
    }

    /** Admin sign-in, step 2: the challenge from /auth/login plus the authenticator or recovery code. */
    @PostMapping("/login/mfa")
    public AuthResultResponse loginMfa(@Valid @RequestBody MfaLoginRequest req, HttpServletRequest http) {
        return authService.loginMfa(req, clientUserAgent(http), clientKey(http));
    }

    /** Admin first-time setup: confirm the authenticator; returns the recovery codes once. */
    @PostMapping("/mfa/enroll/confirm")
    public RecoveryCodesResponse confirmMfaEnrollment(@Valid @RequestBody MfaEnrollConfirmRequest req, HttpServletRequest http) {
        return new RecoveryCodesResponse(authService.confirmMfaEnrollment(req, clientKey(http)));
    }

    @GetMapping("/mfa/status")
    public MfaStatusResponse mfaStatus(@AuthenticationPrincipal AuthPrincipal principal) {
        return authService.mfaStatus(requireAuth(principal).userId());
    }

    @PostMapping("/mfa/recovery-codes")
    public RecoveryCodesResponse regenerateRecoveryCodes(@Valid @RequestBody RegenerateRecoveryCodesRequest req,
                                                         @AuthenticationPrincipal AuthPrincipal principal,
                                                         HttpServletRequest http) {
        return new RecoveryCodesResponse(authService.regenerateRecoveryCodes(requireAuth(principal).userId(), req,
                clientKey(http)));
    }

    /** The signed-in user's own account. */
    @GetMapping("/me")
    public UserResponse me(@AuthenticationPrincipal AuthPrincipal principal) {
        return authService.me(requireAuth(principal).userId());
    }

    @PostMapping("/refresh")
    public AuthResultResponse refresh(@Valid @RequestBody RefreshRequest req, HttpServletRequest http) {
        return authService.refresh(req.refreshToken(), clientUserAgent(http), clientKey(http));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestBody(required = false) LogoutRequest req) {
        authService.logout(req != null ? req.refreshToken() : null);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/invite/accept")
    public AuthResultResponse acceptInvite(@Valid @RequestBody InviteAcceptRequest req) {
        return authService.acceptInvite(req);
    }

    /**
     * "Forgot password". Limited per client (429 when over) and per email address (over
     * that, nothing is sent but the answer is the same, so it never reveals an account).
     */
    @PostMapping("/password/reset-request")
    public ResponseEntity<Void> requestPasswordReset(@Valid @RequestBody PasswordResetRequest req, HttpServletRequest http) {
        passwordResetRateLimiter.checkClient(clientKey(http));
        if (passwordResetRateLimiter.allowEmail(req.email())) {
            authService.requestPasswordReset(req);
        }
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/password/reset")
    public ResponseEntity<Void> confirmPasswordReset(@Valid @RequestBody PasswordResetConfirmRequest req) {
        authService.confirmPasswordReset(req);
        return ResponseEntity.noContent().build();
    }

    /** Self-service, from the logged-in Profile page — requires the current password. */
    @PostMapping("/me/password")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest req,
                                                @AuthenticationPrincipal AuthPrincipal principal) {
        authService.changePassword(requireAuth(principal).userId(), req);
        return ResponseEntity.noContent().build();
    }

    /** Starts a self-service email change; a confirmation link is emailed to the new address. */
    @PostMapping("/me/email/request")
    public ResponseEntity<Void> requestEmailChange(@Valid @RequestBody ChangeEmailRequest req,
                                                    @AuthenticationPrincipal AuthPrincipal principal) {
        authService.requestEmailChange(requireAuth(principal).userId(), req);
        return ResponseEntity.noContent().build();
    }

    /** Cancels an outstanding email-change request. */
    @DeleteMapping("/me/email/pending")
    public ResponseEntity<Void> cancelPendingEmail(@AuthenticationPrincipal AuthPrincipal principal) {
        authService.cancelPendingEmail(requireAuth(principal).userId());
        return ResponseEntity.noContent().build();
    }

    /** Public: the emailed confirmation link may be opened in a different browser/session. */
    @PostMapping("/me/email/confirm")
    public ResponseEntity<Void> confirmEmailChange(@Valid @RequestBody ConfirmEmailChangeRequest req) {
        authService.confirmEmailChange(req);
        return ResponseEntity.noContent().build();
    }

    /** {@code /auth/**} is {@code permitAll} at the filter level, so self-service endpoints must check this themselves. */
    private static AuthPrincipal requireAuth(AuthPrincipal principal) {
        if (principal == null) {
            throw new UnauthorizedException("Sign in required");
        }
        return principal;
    }
}
