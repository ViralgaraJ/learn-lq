package com.viralgaraj.lms.security;

import com.viralgaraj.lms.domain.enums.Role;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SecurityUtilsTest {

    private static final UUID COMPANY_A = UUID.randomUUID();
    private static final UUID COMPANY_B = UUID.randomUUID();

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private void authenticate(Role role, UUID companyId) {
        AuthPrincipal principal = new AuthPrincipal(UUID.randomUUID(), "u@x.com", role, companyId, "Eng");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, List.of()));
    }

    @Test
    void currentPrincipalReturnsAuthenticatedPrincipal() {
        authenticate(Role.HR, COMPANY_A);
        assertThat(SecurityUtils.currentPrincipal().companyId()).isEqualTo(COMPANY_A);
    }

    @Test
    void currentPrincipalThrowsWhenUnauthenticated() {
        assertThatThrownBy(SecurityUtils::currentPrincipal).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void currentPrincipalThrowsWhenPrincipalIsNotAuthPrincipal() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("anonymous", null, List.of()));
        assertThatThrownBy(SecurityUtils::currentPrincipal).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void isAdminReflectsRole() {
        authenticate(Role.ADMIN, COMPANY_A);
        assertThat(SecurityUtils.isAdmin()).isTrue();
        authenticate(Role.HR, COMPANY_A);
        assertThat(SecurityUtils.isAdmin()).isFalse();
    }

    @Test
    void resolveCompanyScopeLetsAdminRequestAnyCompanyOrAll() {
        authenticate(Role.ADMIN, COMPANY_A);
        assertThat(SecurityUtils.resolveCompanyScope(COMPANY_B)).isEqualTo(COMPANY_B);
        assertThat(SecurityUtils.resolveCompanyScope(null)).isNull(); // all companies
    }

    @Test
    void resolveCompanyScopeForcesNonAdminToOwnCompany() {
        authenticate(Role.HR, COMPANY_A);
        assertThat(SecurityUtils.resolveCompanyScope(COMPANY_B)).isEqualTo(COMPANY_A);
        assertThat(SecurityUtils.resolveCompanyScope(null)).isEqualTo(COMPANY_A);
    }

    @Test
    void assertSameCompanyOrAdminAllowsAdminAnywhere() {
        authenticate(Role.ADMIN, COMPANY_A);
        SecurityUtils.assertSameCompanyOrAdmin(COMPANY_B); // no throw
        SecurityUtils.assertSameCompanyOrAdmin(null);      // no throw
    }

    @Test
    void assertSameCompanyOrAdminAllowsNonAdminInOwnCompany() {
        authenticate(Role.HR, COMPANY_A);
        SecurityUtils.assertSameCompanyOrAdmin(COMPANY_A); // no throw
    }

    @Test
    void assertSameCompanyOrAdminBlocksCrossCompany() {
        authenticate(Role.HR, COMPANY_A);
        assertThatThrownBy(() -> SecurityUtils.assertSameCompanyOrAdmin(COMPANY_B))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void assertSameCompanyOrAdminBlocksNullTargetForNonAdmin() {
        authenticate(Role.EMPLOYEE, COMPANY_A);
        assertThatThrownBy(() -> SecurityUtils.assertSameCompanyOrAdmin(null))
                .isInstanceOf(AccessDeniedException.class);
    }
}
