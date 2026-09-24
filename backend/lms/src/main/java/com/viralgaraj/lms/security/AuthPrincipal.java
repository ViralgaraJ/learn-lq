package com.viralgaraj.lms.security;

import com.viralgaraj.lms.domain.enums.Role;

import java.util.UUID;

/** The authenticated identity carried in the SecurityContext (resolved from the JWT). */
public record AuthPrincipal(
        UUID userId,
        String email,
        Role role,
        UUID companyId,
        String department,
        /** The device session behind the request; null for tokens issued before sessions existed. */
        UUID sessionId
) {
    public AuthPrincipal(UUID userId, String email, Role role, UUID companyId, String department) {
        this(userId, email, role, companyId, department, null);
    }
}
