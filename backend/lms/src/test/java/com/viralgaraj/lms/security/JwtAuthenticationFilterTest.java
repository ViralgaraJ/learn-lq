package com.viralgaraj.lms.security;

import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.service.SessionService;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.UUID;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class JwtAuthenticationFilterTest {

    private final JwtService jwtService = new JwtService(new JwtProperties("secret-secret-secret-secret-32bytes!!", "iss", 3600, 1));
    private final SessionService sessionService = mock(SessionService.class);
    private final JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwtService, sessionService);

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private String tokenFor(Role role) {
        User user = Fixtures.user(Fixtures.company("Acme"), role, "Al Ice");
        return jwtService.generateAccessToken(user);
    }

    @Test
    void validBearerTokenPopulatesSecurityContext() throws Exception {
        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        FilterChain chain = mock(FilterChain.class);
        when(request.getHeader("Authorization")).thenReturn("Bearer " + tokenFor(Role.HR));

        filter.doFilterInternal(request, response, chain);

        var auth = SecurityContextHolder.getContext().getAuthentication();
        assertThat(auth).isNotNull();
        assertThat(auth.getPrincipal()).isInstanceOf(AuthPrincipal.class);
        assertThat(((AuthPrincipal) auth.getPrincipal()).role()).isEqualTo(Role.HR);
        verify(chain).doFilter(request, response);
    }

    @Test
    void missingHeaderLeavesContextEmpty() throws Exception {
        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        FilterChain chain = mock(FilterChain.class);
        when(request.getHeader("Authorization")).thenReturn(null);

        filter.doFilterInternal(request, response, chain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(chain).doFilter(request, response);
    }

    @Test
    void invalidTokenIsRejectedButChainContinues() throws Exception {
        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        FilterChain chain = mock(FilterChain.class);
        when(request.getHeader("Authorization")).thenReturn("Bearer garbage.token.value");

        filter.doFilterInternal(request, response, chain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(chain).doFilter(request, response);
    }

    @Test
    void liveSessionAuthenticatesAndCarriesTheSessionId() throws Exception {
        UUID sid = UUID.randomUUID();
        User user = Fixtures.user(Fixtures.company("Acme"), Role.EMPLOYEE, "Al Ice");
        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        FilterChain chain = mock(FilterChain.class);
        when(request.getHeader("Authorization")).thenReturn("Bearer " + jwtService.generateAccessToken(user, sid));
        when(sessionService.revokedReason(sid)).thenReturn(null);

        filter.doFilterInternal(request, response, chain);

        var principal = (AuthPrincipal) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        assertThat(principal.sessionId()).isEqualTo(sid);
        verify(sessionService).touch(sid);
        verify(chain).doFilter(request, response);
    }

    @Test
    void revokedSessionIsRejectedWithItsReason() throws Exception {
        UUID sid = UUID.randomUUID();
        User user = Fixtures.user(Fixtures.company("Acme"), Role.EMPLOYEE, "Al Ice");
        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        FilterChain chain = mock(FilterChain.class);
        when(request.getHeader("Authorization")).thenReturn("Bearer " + jwtService.generateAccessToken(user, sid));
        when(request.getRequestURI()).thenReturn("/courses");
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        when(sessionService.revokedReason(sid)).thenReturn(SessionRevokeReason.LIMIT_EVICTED);

        filter.doFilterInternal(request, response, chain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(response).setStatus(401);
        verify(response).setHeader(JwtAuthenticationFilter.SESSION_REVOKED_HEADER, "LIMIT_EVICTED");
        verify(chain, never()).doFilter(any(), any());
    }

    @Test
    void preSessionTokensWithoutSidStillWork() throws Exception {
        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        FilterChain chain = mock(FilterChain.class);
        when(request.getHeader("Authorization")).thenReturn("Bearer " + tokenFor(Role.EMPLOYEE));

        filter.doFilterInternal(request, response, chain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNotNull();
        verify(sessionService, never()).revokedReason(any());
    }
}
