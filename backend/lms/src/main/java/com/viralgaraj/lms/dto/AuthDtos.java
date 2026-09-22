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

    public record LoginRequest(
            @Email @NotBlank String email,
            @NotBlank String password) {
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
            String providerAccountId) {
    }

    public record RefreshRequest(@NotBlank String refreshToken) {
    }

    public record LogoutRequest(String refreshToken) {
    }

    public record InviteAcceptRequest(
            @NotBlank String token,
            @NotBlank @Size(min = 8, message = "must be at least 8 characters") String password) {
    }

    public record PasswordResetRequest(@Email @NotBlank String email) {
    }

    public record PasswordResetConfirmRequest(
            @NotBlank String token,
            @NotBlank @Size(min = 8, message = "must be at least 8 characters") String password) {
    }

    /** Self-service password change from Profile; requires the current password. */
    public record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank @Size(min = 8, message = "must be at least 8 characters") String newPassword) {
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

    public record AuthResultResponse(
            UserResponse user,
            String accessToken,
            String refreshToken,
            long expiresIn) {
    }
}
