package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;

/** Auth request/response payloads. */
public final class AuthDtos {

    private AuthDtos() {
    }

    /**
     * {@code deviceId}: the browser's stable random id, so signing in again on the same
     * browser replaces its session instead of using up a device slot.
     * {@code evictSessionIds}: devices the user confirmed to sign out on the sign-in page
     * after reaching a SIGN_OUT_OLDEST device limit (ignored under BLOCK_NEW).
     * {@code confirmDeviceSignOut}: the client can show that confirmation. Then reaching a
     * SIGN_OUT_OLDEST limit answers 409 with the devices instead of signing the oldest out
     * unseen; other clients keep the old behaviour.
     */
    public record LoginRequest(
            @Email @NotBlank String email,
            @NotBlank String password,
            @Size(max = 64) String deviceId,
            @Size(max = 20) java.util.List<java.util.UUID> evictSessionIds,
            /** "Keep me signed in". False = a short sign-in (see AuthService); null = keep signed in. */
            Boolean rememberMe,
            Boolean confirmDeviceSignOut) {

        public LoginRequest(String email, String password) {
            this(email, password, null, null, null, null);
        }

        public LoginRequest(String email, String password, String deviceId, java.util.List<java.util.UUID> evictSessionIds) {
            this(email, password, deviceId, evictSessionIds, null, null);
        }

        public LoginRequest(String email, String password, String deviceId, java.util.List<java.util.UUID> evictSessionIds,
                            Boolean rememberMe) {
            this(email, password, deviceId, evictSessionIds, rememberMe, null);
        }
    }

    public record RegisterRequest(
            @NotBlank @Size(max = 100) String fullName,
            @Email @NotBlank @Size(max = 254) String email,
            @NotBlank String companyId,
            @Size(max = 100) String department) {
    }

    public record OAuthCallbackRequest(
            @Email @NotBlank String email,
            String name,
            String image,
            @NotBlank String provider,
            String providerAccountId,
            @Size(max = 64) String deviceId,
            /** True for the sign-in gate: run every check (including the device limit) but open no session. */
            Boolean checkOnly) {

        public OAuthCallbackRequest(String email, String name, String image, String provider, String providerAccountId) {
            this(email, name, image, provider, providerAccountId, null, null);
        }
    }

    public record RefreshRequest(@NotBlank String refreshToken) {
    }

    public record LogoutRequest(String refreshToken) {
    }

    public record InviteAcceptRequest(
            @NotBlank String token,
            @NotBlank String password) {
    }

    public record PasswordResetRequest(@Email @NotBlank String email) {
    }

    public record PasswordResetConfirmRequest(
            @NotBlank String token,
            @NotBlank String password) {
    }

    /** Self-service password change from Profile; requires the current password. */
    public record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank String newPassword) {
    }

    /** Starts a self-service email change; the new address must confirm via an emailed link. */
    public record ChangeEmailRequest(
            @Email @NotBlank @Size(max = 254) String newEmail,
            @NotBlank String currentPassword) {
    }

    public record ConfirmEmailChangeRequest(@NotBlank String token) {
    }

    public record UserResponse(
            String id,
            String companyId,
            /** The company's display name (null for accounts without one). */
            String companyName,
            String email,
            String pendingEmail,
            String fullName,
            String avatarUrl,
            String role,
            String status,
            String department,
            Instant lastLogin) {

        public static UserResponse from(User u) {
            return new UserResponse(
                    u.getId().toString(),
                    u.getCompany() != null ? u.getCompany().getId().toString() : null,
                    u.getCompany() != null ? u.getCompany().getName() : null,
                    u.getEmail(),
                    u.getPendingEmail(),
                    u.getFullName(),
                    u.getAvatarUrl(),
                    u.getRole().name(),
                    u.getStatus().name(),
                    u.getDepartment() != null ? u.getDepartment().getName() : null,
                    u.getLastLoginAt());
        }
    }

    /**
     * Tokens after a sign-in. For an admin's password step the tokens are absent and
     * {@code mfa} is VERIFY or ENROLL with the challenge to continue with (null fields are
     * left out of the JSON, so other roles' responses are unchanged).
     */
    public record AuthResultResponse(
            UserResponse user,
            String accessToken,
            String refreshToken,
            long expiresIn,
            String mfa,
            String mfaToken,
            String otpauthUri,
            String secret,
            Integer recoveryCodesLeft) {

        public AuthResultResponse(UserResponse user, String accessToken, String refreshToken, long expiresIn) {
            this(user, accessToken, refreshToken, expiresIn, null, null, null, null, null);
        }
    }

    /** Second step of an admin sign-in: the challenge plus an app code or a recovery code. */
    public record MfaLoginRequest(
            @NotBlank String mfaToken,
            @Size(max = 12) String code,
            @Size(max = 40) String recoveryCode,
            @Size(max = 64) String deviceId,
            @Size(max = 20) java.util.List<java.util.UUID> evictSessionIds,
            Boolean rememberMe,
            Boolean confirmDeviceSignOut) {
    }

    public record MfaEnrollConfirmRequest(@NotBlank String mfaToken, @NotBlank @Size(max = 12) String code) {
    }

    public record RecoveryCodesResponse(java.util.List<String> recoveryCodes) {
    }

    public record MfaStatusResponse(boolean enabled, Instant enabledAt, int recoveryCodesLeft) {
    }

    public record RegenerateRecoveryCodesRequest(@NotBlank String currentPassword, @NotBlank @Size(max = 12) String code) {
    }
}
