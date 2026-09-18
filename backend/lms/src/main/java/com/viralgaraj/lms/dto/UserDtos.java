package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

import java.time.Instant;

/** Admin user-management payloads (all roles). */
public final class UserDtos {

    private UserDtos() {
    }

    /** Mirrors the frontend User type (src/types/index.ts). */
    public record UserResponse(
            String id,
            String companyId,
            String companyName,
            String email,
            String fullName,
            String avatarUrl,
            String role,
            String status,
            String department,
            Instant lastLogin,
            Instant createdAt,
            Instant updatedAt) {

        public static UserResponse from(User u) {
            return new UserResponse(
                    u.getId().toString(),
                    u.getCompany() != null ? u.getCompany().getId().toString() : null,
                    u.getCompany() != null ? u.getCompany().getName() : null,
                    u.getEmail(),
                    u.getFullName(),
                    u.getAvatarUrl(),
                    u.getRole().name(),
                    u.getStatus().name(),
                    u.getDepartment() != null ? u.getDepartment().getName() : null,
                    u.getLastLoginAt(),
                    u.getCreatedAt(),
                    u.getUpdatedAt());
        }
    }

    public record CreateUserRequest(
            @NotBlank String fullName,
            @Email @NotBlank String email,
            @NotBlank String role,
            String department,
            /** The company this user belongs to (required — Admin picks it). */
            java.util.UUID companyId) {
    }

    public record UpdateUserRequest(
            String role,
            String status,
            String department) {
    }
}
