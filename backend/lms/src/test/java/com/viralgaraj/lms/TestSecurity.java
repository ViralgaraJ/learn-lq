package com.viralgaraj.lms;

import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.security.AuthPrincipal;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.UUID;

/** Helpers to place an {@link AuthPrincipal} in the SecurityContext for unit tests. */
public final class TestSecurity {

    private TestSecurity() {
    }

    public static void as(Role role, UUID userId, UUID companyId) {
        AuthPrincipal principal = new AuthPrincipal(userId, "u@x.com", role, companyId, "Eng");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, List.of()));
    }

    public static void asAdmin() {
        as(Role.ADMIN, UUID.randomUUID(), UUID.randomUUID());
    }

    public static void asHr(UUID companyId) {
        as(Role.HR, UUID.randomUUID(), companyId);
    }

    public static void asEmployee(UUID userId, UUID companyId) {
        as(Role.EMPLOYEE, userId, companyId);
    }

    public static void clear() {
        SecurityContextHolder.clearContext();
    }
}
