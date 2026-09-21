package com.viralgaraj.lms.dto;

import com.viralgaraj.lms.domain.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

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
            Instant updatedAt,
            boolean awaitingApproval) {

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
                    u.getUpdatedAt(),
                    u.isAwaitingApproval());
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

    /** Every field is optional; only the ones sent are changed. */
    public record UpdateUserRequest(
            String role,
            String status,
            String department,
            @Size(min = 2, max = 100) String fullName,
            @Email @Size(max = 255) String email,
            /** Moves the user to another company; the department is reset unless one is sent too. */
            java.util.UUID companyId) {

        public UpdateUserRequest(String role, String status, String department) {
            this(role, status, department, null, null, null);
        }

        public UpdateUserRequest(String role, String status, String department, String fullName, String email) {
            this(role, status, department, fullName, email, null);
        }
    }
}
