package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.AuthDtos.*;
import com.viralgaraj.lms.dto.DeviceDtos.CreateRemovalRequestInput;
import com.viralgaraj.lms.dto.DeviceDtos.DeviceView;
import com.viralgaraj.lms.service.AuthService;
import com.viralgaraj.lms.service.DeviceService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final DeviceService deviceService;

    @PostMapping("/login")
    public AuthResultResponse login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        return authService.login(req, http.getHeader("User-Agent"), http.getRemoteAddr());
    }

    @PostMapping("/register")
    public ResponseEntity<Void> register(@Valid @RequestBody RegisterRequest req) {
        authService.register(req);
        return ResponseEntity.noContent().build();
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

    /**
     * The device list behind a device-limit-exceeded login attempt. Gated by
     * the one-time token from that 409 (not a login itself — the user already
     * proved their password to get that token), so this is safe unauthenticated.
     */
    @GetMapping("/device-requests/context")
    public List<DeviceView> deviceRequestContext(@RequestParam String token) {
        return deviceService.deviceContext(token);
    }

    @PostMapping("/device-requests")
    public ResponseEntity<Void> createDeviceRequest(@Valid @RequestBody CreateRemovalRequestInput req) {
        deviceService.createRemovalRequest(req.token(), req.deviceId(), req.note());
        return ResponseEntity.noContent().build();
    }
}
