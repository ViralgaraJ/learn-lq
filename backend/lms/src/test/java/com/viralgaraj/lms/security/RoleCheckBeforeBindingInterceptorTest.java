package com.viralgaraj.lms.security;

import com.viralgaraj.lms.domain.enums.Role;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.method.HandlerMethod;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RoleCheckBeforeBindingInterceptorTest {

    private final RoleCheckBeforeBindingInterceptor interceptor = new RoleCheckBeforeBindingInterceptor();

    static class Sample {
        @PreAuthorize("hasRole('ADMIN')")
        public void adminOnly() {
        }

        @PreAuthorize("hasAnyRole('HR','ADMIN')")
        public void staff() {
        }

        public void open() {
        }
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static void as(Role role) {
        AuthPrincipal principal = new AuthPrincipal(UUID.randomUUID(), "u@x.com", role, UUID.randomUUID(), "Eng");
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                principal, null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }

    private boolean call(String method) throws Exception {
        HandlerMethod hm = new HandlerMethod(new Sample(), Sample.class.getMethod(method));
        return interceptor.preHandle(new MockHttpServletRequest(), new MockHttpServletResponse(), hm);
    }

    @Test
    void refusesARoleThatTheMethodDoesNotAllowBeforeTheBodyIsRead() {
        as(Role.HR);
        assertThatThrownBy(() -> call("adminOnly")).isInstanceOf(AccessDeniedException.class);
        as(Role.EMPLOYEE);
        assertThatThrownBy(() -> call("staff")).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void letsAllowedRolesAndUnannotatedMethodsThrough() throws Exception {
        as(Role.ADMIN);
        assertThat(call("adminOnly")).isTrue();
        as(Role.HR);
        assertThat(call("staff")).isTrue();
        as(Role.EMPLOYEE);
        assertThat(call("open")).isTrue();
    }
}
