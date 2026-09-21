package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.AuthDtos.*;
import com.viralgaraj.lms.service.AuthService;
import com.viralgaraj.lms.service.RegisterRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final RegisterRateLimiter registerRateLimiter;
    private final com.viralgaraj.lms.service.PlatformSettingsService platformSettingsService;

    @PostMapping("/login")
    public AuthResultResponse login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        return authService.login(req, http.getHeader("User-Agent"), http.getRemoteAddr());
    }

    /** Public: lets the sign-up page say up front whether self-registration is open. */
    @GetMapping("/registration-status")
    public java.util.Map<String, Boolean> registrationStatus() {
        return java.util.Map.of("selfRegistrationEnabled", platformSettingsService.selfRegistrationEnabled());
    }

    @PostMapping("/register")
    public ResponseEntity<Void> register(@Valid @RequestBody RegisterRequest req, HttpServletRequest http) {
        registerRateLimiter.check(clientKey(http));
        authService.register(req);
        return ResponseEntity.noContent().build();
    }

    /** Client IP, honouring X-Forwarded-For when the frontend proxy sets it. */
    private static String clientKey(HttpServletRequest http) {
        String forwarded = http.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return http.getRemoteAddr();
    }

    @PostMapping("/oauth-callback")
    public AuthResultResponse oauthCallback(@Valid @RequestBody OAuthCallbackRequest req, HttpServletRequest http) {
        return authService.oauthCallback(req, http.getHeader("User-Agent"), http.getRemoteAddr());
    }

    @GetMapping("/me")
    public UserResponse me(@RequestParam String email) {
        return authService.me(email);
    }

    @PostMapping("/refresh")
    public AuthResultResponse refresh(@Valid @RequestBody RefreshRequest req, HttpServletRequest http) {
        return authService.refresh(req.refreshToken(), http.getHeader("User-Agent"), http.getRemoteAddr());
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

    @PostMapping("/password/reset-request")
    public ResponseEntity<Void> requestPasswordReset(@Valid @RequestBody PasswordResetRequest req) {
        authService.requestPasswordReset(req);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/password/reset")
    public ResponseEntity<Void> confirmPasswordReset(@Valid @RequestBody PasswordResetConfirmRequest req) {
        authService.confirmPasswordReset(req);
        return ResponseEntity.noContent().build();
    }
}
