package com.viralgaraj.lms.security;

import com.viralgaraj.lms.domain.enums.Role;

import java.util.UUID;

/** The authenticated identity carried in the SecurityContext (resolved from the JWT). */
public record AuthPrincipal(
        UUID userId,
        String email,
        Role role,
        UUID companyId,
        String department
) {
}
