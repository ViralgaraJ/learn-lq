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
    /** One page of the admin Users table, plus platform-wide counts per tab and per role. */
    public record UserPage(java.util.List<UserResponse> items, int page, int size, long total,
                           java.util.Map<String, Long> counts, java.util.Map<String, Long> roles) {
    }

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
            boolean awaitingApproval,
            /** False for accounts that must never be emailed (demo / test). */
            boolean emailEnabled,
            /** When the person joined the company (an HR record); not the account creation date. */
            java.time.LocalDate joinedAt,
            /** Employees only: when their first series opens. Set by HR. */
            java.time.LocalDate programStartDate) {

        public static UserResponse from(User u) {
            return from(u, null);
        }

        public static UserResponse from(User u, java.time.LocalDate programStartDate) {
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
                    u.isAwaitingApproval(),
                    !u.isEmailSuppressed(),
                    u.getJoinedAt(),
                    programStartDate);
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
            java.util.UUID companyId,
            /** False = never email this person (demo / test accounts). */
            Boolean emailEnabled) {

        public UpdateUserRequest(String role, String status, String department, String fullName, String email,
                                 java.util.UUID companyId) {
            this(role, status, department, fullName, email, companyId, null);
        }

        public UpdateUserRequest(String role, String status, String department) {
            this(role, status, department, null, null, null, null);
        }

        public UpdateUserRequest(String role, String status, String department, String fullName, String email) {
            this(role, status, department, fullName, email, null, null);
        }
    }
}
