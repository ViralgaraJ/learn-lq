package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.AuthDtos.AuthResultResponse;
import com.viralgaraj.lms.dto.AuthDtos.LoginRequest;
import com.viralgaraj.lms.service.AuthService;
import com.viralgaraj.lms.service.CompanyService;
import com.viralgaraj.lms.service.DepartmentService;
import com.viralgaraj.lms.service.LoginThrottle;
import com.viralgaraj.lms.service.PasswordResetRateLimiter;
import com.viralgaraj.lms.service.PlatformSettingsService;
import com.viralgaraj.lms.service.RegisterRateLimiter;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthControllerMfaTest {

    private final AuthService authService = mock(AuthService.class);
    private final LoginThrottle throttle = mock(LoginThrottle.class);
    private final AuthController controller = new AuthController(authService, mock(RegisterRateLimiter.class),
            mock(PasswordResetRateLimiter.class), mock(InternalCallGuard.class), throttle,
            mock(PlatformSettingsService.class), mock(CompanyService.class), mock(DepartmentService.class));

    @Test
    void passwordStepDoesNotResetThrottleForMfa() {
        when(authService.login(any(), any(), any())).thenReturn(
                new AuthResultResponse(null, null, null, 0, "VERIFY", "tok", null, null, null));
        controller.login(new LoginRequest("admin@x.com", "pw"), new MockHttpServletRequest());
        verify(throttle, never()).recordSuccess(any());
    }

    @Test
    void passwordStepResetsThrottleForHr() {
        when(authService.login(any(), any(), any())).thenReturn(new AuthResultResponse(null, "a", "r", 3600));
        controller.login(new LoginRequest("hr@x.com", "pw"), new MockHttpServletRequest());
        verify(throttle).recordSuccess("hr@x.com");
    }
}
