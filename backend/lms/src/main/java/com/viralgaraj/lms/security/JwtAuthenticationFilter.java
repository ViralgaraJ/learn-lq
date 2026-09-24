package com.viralgaraj.lms.security;

import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.service.SessionService;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";

    /** Header telling the frontend why a session ended (see {@code SessionRevokeReason}). */
    public static final String SESSION_REVOKED_HEADER = "X-Session-Revoked";

    private final JwtService jwtService;
    private final SessionService sessionService;

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain) throws ServletException, IOException {

        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith(BEARER_PREFIX)
                && SecurityContextHolder.getContext().getAuthentication() == null) {
            String token = header.substring(BEARER_PREFIX.length());
            Claims claims = null;
            try {
                claims = jwtService.parse(token).getPayload();
            } catch (Exception ex) {
                log.debug("Rejected JWT: {}", ex.getMessage());
            }
            if (claims != null) {
                String sid = claims.get("sid", String.class);
                UUID sessionId = sid != null ? UUID.fromString(sid) : null;
                // A valid signature isn't enough: the device session must still be live,
                // so a sign-out, device-limit eviction or admin revoke takes effect at once.
                // Tokens minted before sessions existed carry no sid and simply age out.
                if (sessionId != null) {
                    SessionRevokeReason reason = sessionService.revokedReason(sessionId);
                    if (reason != null) {
                        writeRevoked(request, response, reason);
                        return;
                    }
                    sessionService.touch(sessionId);
                }
                String role = claims.get("role", String.class);
                String companyId = claims.get("companyId", String.class);

                AuthPrincipal principal = new AuthPrincipal(
                        UUID.fromString(claims.getSubject()),
                        claims.get("email", String.class),
                        Role.valueOf(role),
                        companyId != null ? UUID.fromString(companyId) : null,
                        claims.get("department", String.class),
                        sessionId);

                var authentication = new UsernamePasswordAuthenticationToken(
                        principal, null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
                authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(authentication);
            }
        }

        filterChain.doFilter(request, response);
    }

    private static void writeRevoked(HttpServletRequest request, HttpServletResponse response,
                                     SessionRevokeReason reason) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setHeader(SESSION_REVOKED_HEADER, reason.name());
        response.setContentType("application/json");
        response.getWriter().write("{\"message\":\"Your session has ended. Please sign in again.\","
                + "\"code\":\"SESSION_REVOKED\",\"field\":\"" + reason.name() + "\",\"status\":401,"
                + "\"path\":\"" + request.getRequestURI().replace("\"", "") + "\"}");
    }
}
