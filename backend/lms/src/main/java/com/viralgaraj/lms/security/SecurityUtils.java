package com.viralgaraj.lms.security;

import com.viralgaraj.lms.domain.enums.Role;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.UUID;

/**
 * Tenant-scoping helpers built on the authenticated {@link AuthPrincipal}.
 *
 * <p>Multi-tenancy rule: ADMIN is a global super-admin (sees/acts across every
 * company); HR and EMPLOYEE are confined to their own {@code companyId}. These
 * helpers centralise that rule so every service enforces it consistently.
 */
public final class SecurityUtils {

    private SecurityUtils() {
    }

    /** The current request's principal, or throws if unauthenticated. */
    public static AuthPrincipal currentPrincipal() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthPrincipal principal) {
            return principal;
        }
        throw new AccessDeniedException("Authentication required");
    }

    public static boolean isAdmin() {
        return currentPrincipal().role() == Role.ADMIN;
    }

    /**
     * The caller's company for content scoping (course curriculum), or
     * {@code null} for "no company view" — ADMIN (platform authoring) and
     * unauthenticated callers both see the raw, unscoped catalog.
     */
    public static UUID currentCompanyIdOrNull() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthPrincipal principal) {
            return principal.role() == Role.ADMIN ? null : principal.companyId();
        }
        return null;
    }

    /**
     * Resolve which company a listing/analytics request should be scoped to.
     * ADMIN may request any company (or {@code null} = all companies); everyone
     * else is forced to their own company regardless of what they asked for.
     *
     * @return the company to filter by, or {@code null} meaning "all companies"
     *         (only ever returned for ADMIN).
     */
    public static UUID resolveCompanyScope(UUID requestedCompanyId) {
        AuthPrincipal principal = currentPrincipal();
        if (principal.role() == Role.ADMIN) {
            return requestedCompanyId; // null => all companies
        }
        return principal.companyId();
    }

    /**
     * Guard a by-id resource: a non-admin may only touch resources that belong
     * to their own company. ADMIN passes unconditionally.
     */
    public static void assertSameCompanyOrAdmin(UUID targetCompanyId) {
        AuthPrincipal principal = currentPrincipal();
        if (principal.role() == Role.ADMIN) {
            return;
        }
        if (targetCompanyId == null || !targetCompanyId.equals(principal.companyId())) {
            throw new AccessDeniedException("You cannot access resources from another company");
        }
    }
}
