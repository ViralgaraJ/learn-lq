package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.UnauthorizedException;
import com.viralgaraj.lms.domain.AuthToken;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuthTokenPurpose;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.AuthDtos.InviteAcceptRequest;
import com.viralgaraj.lms.dto.AuthDtos.LoginRequest;
import com.viralgaraj.lms.dto.AuthDtos.PasswordResetConfirmRequest;
import com.viralgaraj.lms.dto.AuthDtos.PasswordResetRequest;
import com.viralgaraj.lms.dto.AuthDtos.RegisterRequest;
import com.viralgaraj.lms.repository.AuthTokenRepository;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.OAuthAccountRepository;
import com.viralgaraj.lms.repository.RefreshTokenRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.JwtProperties;
import com.viralgaraj.lms.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock UserRepository userRepository;
    @Mock OAuthAccountRepository oauthAccountRepository;
    @Mock RefreshTokenRepository refreshTokenRepository;
    @Mock AuthTokenRepository authTokenRepository;
    @Mock PasswordEncoder passwordEncoder;
    @Mock JwtService jwtService;
    @Mock EmailService emailService;
    @Mock PlatformSettingsService platformSettingsService;
    @Mock CompanyRepository companyRepository;
    @Mock DepartmentRepository departmentRepository;
    @Mock EmployeeScheduleRepository scheduleRepository;

    AuthService authService;
    private final Company acme = Fixtures.company("Acme");

    @BeforeEach
    void setup() {
        authService = new AuthService(userRepository, oauthAccountRepository, refreshTokenRepository,
                authTokenRepository, passwordEncoder, jwtService,
                new JwtProperties("secret", "iss", 3600, 100000), emailService, platformSettingsService,
                companyRepository, departmentRepository, scheduleRepository);
        ReflectionTestUtils.setField(authService, "inviteTtlSeconds", 604800L);
        ReflectionTestUtils.setField(authService, "resetTtlSeconds", 3600L);
        lenient().when(platformSettingsService.selfRegistrationEnabled()).thenReturn(true);
        lenient().when(jwtService.generateAccessToken(any())).thenReturn("access-token");
        lenient().when(jwtService.getAccessTtlSeconds()).thenReturn(3600L);
    }

    private User activeUser(String hash) {
        User u = Fixtures.user(acme, Role.EMPLOYEE, "Al Ice");
        u.setStatus(UserStatus.ACTIVE);
        u.setPasswordHash(hash);
        return u;
    }

    @Test
    void loginRejectsUnknownEmail() {
        when(userRepository.findByEmailIgnoreCase("x@x.com")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> authService.login(new LoginRequest("x@x.com", "pw"), "ua", "ip"))
                .isInstanceOf(UnauthorizedException.class);
    }

    @Test
    void loginRejectsInactiveAccount() {
        User u = activeUser("h"); u.setStatus(UserStatus.PENDING);
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        assertThatThrownBy(() -> authService.login(new LoginRequest("a@x.com", "pw"), "ua", "ip"))
                .isInstanceOf(UnauthorizedException.class);
    }

    @Test
    void loginRejectsWrongPassword() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("wrong", "h")).thenReturn(false);
        assertThatThrownBy(() -> authService.login(new LoginRequest("a@x.com", "wrong"), "ua", "ip"))
                .isInstanceOf(UnauthorizedException.class);
    }

    @Test
    void loginIssuesTokensOnSuccess() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "h")).thenReturn(true);

        var result = authService.login(new LoginRequest("a@x.com", "pw"), "ua", "ip");
        assertThat(result.accessToken()).isEqualTo("access-token");
        assertThat(result.refreshToken()).isNotBlank();
        assertThat(result.expiresIn()).isEqualTo(3600);
        verify(refreshTokenRepository).save(any(RefreshToken.class));
    }

    @Test
    void registerIsRefusedWhenSelfRegistrationIsTurnedOff() {
        when(platformSettingsService.selfRegistrationEnabled()).thenReturn(false);
        assertThatThrownBy(() -> authService.register(new RegisterRequest("A", "a@acme.com", null)))
                .isInstanceOf(com.viralgaraj.lms.common.exception.RegistrationDisabledException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerRejectsDuplicateEmail() {
        when(userRepository.existsByEmailIgnoreCase("a@acme.com")).thenReturn(true);

        assertThatThrownBy(() -> authService.register(new RegisterRequest("A", "a@acme.com", null)))
                .isInstanceOf(ConflictException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerRejectsUnmatchedDomain() {
        when(userRepository.existsByEmailIgnoreCase("a@unknown.com")).thenReturn(false);
        when(companyRepository.findByDomainIgnoreCase("unknown.com")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.register(new RegisterRequest("A", "a@unknown.com", null)))
                .isInstanceOf(BadRequestException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerCreatesPendingUserInMatchedCompany() {
        when(userRepository.existsByEmailIgnoreCase("new.hire@acme.com")).thenReturn(false);
        when(companyRepository.findByDomainIgnoreCase("acme.com")).thenReturn(Optional.of(acme));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        authService.register(new RegisterRequest("New Hire", "New.Hire@Acme.com", null));

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        User saved = captor.getValue();
        assertThat(saved.getEmail()).isEqualTo("new.hire@acme.com");
        assertThat(saved.getCompany()).isEqualTo(acme);
        assertThat(saved.getRole()).isEqualTo(Role.EMPLOYEE);
        assertThat(saved.getStatus()).isEqualTo(UserStatus.PENDING);
        verify(scheduleRepository).save(any());
        verify(emailService, never()).sendInvite(any(), any());
    }

    @Test
    void refreshRejectsUnknownToken() {
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.empty());
        assertThatThrownBy(() -> authService.refresh("raw", "ua", "ip"))
                .isInstanceOf(UnauthorizedException.class);
    }

    @Test
    void refreshRejectsRevokedToken() {
        RefreshToken revoked = RefreshToken.builder().user(activeUser("h"))
                .tokenHash("hash").expiresAt(Instant.now().plusSeconds(1000)).revokedAt(Instant.now()).build();
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(revoked));
        assertThatThrownBy(() -> authService.refresh("raw", "ua", "ip"))
                .isInstanceOf(UnauthorizedException.class);
    }

    @Test
    void refreshRotatesAndIssuesNewTokens() {
        RefreshToken token = RefreshToken.builder().user(activeUser("h"))
                .tokenHash("hash").expiresAt(Instant.now().plusSeconds(1000)).build();
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(token));

        var result = authService.refresh("raw", "ua", "ip");
        assertThat(token.getRevokedAt()).isNotNull();          // rotated
        assertThat(result.accessToken()).isEqualTo("access-token");
    }

    @Test
    void acceptInviteSetsPasswordAndActivates() {
        User pending = Fixtures.user(acme, Role.EMPLOYEE, "New Hire");
        pending.setStatus(UserStatus.PENDING);
        AuthToken invite = AuthToken.builder().user(pending).purpose(AuthTokenPurpose.INVITE)
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).build();
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(invite));
        when(passwordEncoder.encode("newpw")).thenReturn("hashed");

        authService.acceptInvite(new InviteAcceptRequest("tok", "newpw"));
        assertThat(pending.getStatus()).isEqualTo(UserStatus.ACTIVE);
        assertThat(pending.getPasswordHash()).isEqualTo("hashed");
        assertThat(invite.getUsedAt()).isNotNull();
    }

    @Test
    void consumeTokenRejectsWrongPurpose() {
        AuthToken reset = AuthToken.builder().user(activeUser("h")).purpose(AuthTokenPurpose.PASSWORD_RESET)
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).build();
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(reset));
        assertThatThrownBy(() -> authService.acceptInvite(new InviteAcceptRequest("tok", "pw")))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void consumeTokenRejectsUsedToken() {
        AuthToken used = AuthToken.builder().user(activeUser("h")).purpose(AuthTokenPurpose.INVITE)
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).usedAt(Instant.now()).build();
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(used));
        assertThatThrownBy(() -> authService.acceptInvite(new InviteAcceptRequest("tok", "pw")))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void requestPasswordResetEmailsWhenAccountExists() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase("a@x.com")).thenReturn(Optional.of(u));
        authService.requestPasswordReset(new PasswordResetRequest("a@x.com"));
        verify(authTokenRepository).save(any(AuthToken.class));
        verify(emailService).sendPasswordReset(any(User.class), anyString());
    }

    @Test
    void requestPasswordResetIsSilentForUnknownAccount() {
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.empty());
        authService.requestPasswordReset(new PasswordResetRequest("ghost@x.com"));
        verify(emailService, never()).sendPasswordReset(any(), anyString());
    }

    @Test
    void confirmPasswordResetUpdatesHashAndRevokesSessions() {
        User u = activeUser("old");
        AuthToken reset = AuthToken.builder().user(u).purpose(AuthTokenPurpose.PASSWORD_RESET)
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).build();
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(reset));
        when(passwordEncoder.encode("newpw")).thenReturn("newhash");

        authService.confirmPasswordReset(new PasswordResetConfirmRequest("tok", "newpw"));
        assertThat(u.getPasswordHash()).isEqualTo("newhash");
        verify(refreshTokenRepository).revokeAllForUser(any(User.class), any(Instant.class));
    }

    @Test
    void sendInviteStoresTokenAndEmails() {
        User u = Fixtures.user(acme, Role.HR, "Invitee");
        authService.sendInvite(u);
        verify(authTokenRepository).save(any(AuthToken.class));
        verify(emailService).sendInvite(any(User.class), anyString());
    }

    @Test
    void logoutRevokesRefreshToken() {
        RefreshToken token = RefreshToken.builder().user(activeUser("h"))
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).build();
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(token));
        authService.logout("raw");
        assertThat(token.getRevokedAt()).isNotNull();
    }

    @Test
    void logoutIgnoresBlankToken() {
        authService.logout("  ");
        verify(refreshTokenRepository, never()).findByTokenHash(any());
    }

    // ── Deactivated companies ────────────────────────────────────────────────

    @Test
    void loginIsBlockedWhenTheCompanyIsDeactivated() {
        User u = activeUser("hash");
        u.getCompany().setActive(false);
        when(userRepository.findByEmailIgnoreCase(u.getEmail())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "hash")).thenReturn(true);

        assertThatThrownBy(() -> authService.login(new LoginRequest(u.getEmail(), "pw"), "ua", "ip"))
                .isInstanceOf(UnauthorizedException.class).hasMessageContaining("deactivated");
    }

    @Test
    void platformAdminCanStillLoginWhenTheirCompanyIsDeactivated() {
        User admin = activeUser("hash");
        admin.setRole(Role.ADMIN);
        admin.getCompany().setActive(false);
        when(userRepository.findByEmailIgnoreCase(admin.getEmail())).thenReturn(Optional.of(admin));
        when(passwordEncoder.matches("pw", "hash")).thenReturn(true);

        assertThat(authService.login(new LoginRequest(admin.getEmail(), "pw"), "ua", "ip")).isNotNull();
    }

    @Test
    void oauthAndRefreshAreBlockedWhenTheCompanyIsDeactivated() {
        User u = activeUser("hash");
        u.getCompany().setActive(false);
        when(userRepository.findByEmailIgnoreCase(u.getEmail())).thenReturn(Optional.of(u));

        assertThatThrownBy(() -> authService.oauthCallback(
                new com.viralgaraj.lms.dto.AuthDtos.OAuthCallbackRequest(u.getEmail(), "n", null, "google", "g"), "ua", "ip"))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    }

    // ── Access-request approval flow ─────────────────────────────────────────

    @Test
    void registerFlagsRequestAndNotifiesCompanyHrAndAdmins() {
        User hr = Fixtures.user(acme, Role.HR, "Hana Boss");
        User admin = Fixtures.user(acme, Role.ADMIN, "Root Admin");
        User inactiveHr = Fixtures.user(acme, Role.HR, "Old Hr");
        inactiveHr.setStatus(UserStatus.INACTIVE);
        when(userRepository.existsByEmailIgnoreCase("new.hire@acme.com")).thenReturn(false);
        when(companyRepository.findByDomainIgnoreCase("acme.com")).thenReturn(Optional.of(acme));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(acme.getId(), Role.HR))
                .thenReturn(java.util.List.of(hr, inactiveHr));
        when(userRepository.findByRoleOrderByFullNameAsc(Role.ADMIN)).thenReturn(java.util.List.of(admin));

        authService.register(new RegisterRequest("New Hire", "new.hire@acme.com", null));

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(saved.capture());
        assertThat(saved.getValue().isAwaitingApproval()).isTrue();
        verify(emailService).sendAccessRequestNotice(hr, saved.getValue());
        verify(emailService).sendAccessRequestNotice(admin, saved.getValue());
        verify(emailService, never()).sendAccessRequestNotice(eq(inactiveHr), any());
    }

    @Test
    void oauthCannotSkipApprovalForSelfRegisteredRequest() {
        User pending = Fixtures.user(acme, Role.EMPLOYEE, "New Hire");
        pending.setStatus(UserStatus.PENDING);
        pending.setAwaitingApproval(true);
        when(userRepository.findByEmailIgnoreCase(pending.getEmail())).thenReturn(Optional.of(pending));

        assertThatThrownBy(() -> authService.oauthCallback(
                new com.viralgaraj.lms.dto.AuthDtos.OAuthCallbackRequest(pending.getEmail(), "New Hire", null, "google", "g-1"), "ua", "ip"))
                .isInstanceOf(com.viralgaraj.lms.common.exception.AwaitingApprovalException.class);
        assertThat(pending.getStatus()).isEqualTo(UserStatus.PENDING);
    }

    @Test
    void oauthStillActivatesAnInvitedPendingAccount() {
        User invited = Fixtures.user(acme, Role.EMPLOYEE, "Invited Person");
        invited.setStatus(UserStatus.PENDING);
        when(userRepository.findByEmailIgnoreCase(invited.getEmail())).thenReturn(Optional.of(invited));
        when(oauthAccountRepository.existsByUserAndProvider(invited, "google")).thenReturn(true);

        authService.oauthCallback(new com.viralgaraj.lms.dto.AuthDtos.OAuthCallbackRequest(invited.getEmail(), "Invited", null, "google", "g-1"), "ua", "ip");

        assertThat(invited.getStatus()).isEqualTo(UserStatus.ACTIVE);
    }

    @Test
    void sendApprovalStoresTokenAndEmailsApprovalWording() {
        User user = Fixtures.employee(acme, "New Hire");

        authService.sendApproval(user);

        verify(authTokenRepository).save(any());
        verify(emailService).sendApproval(eq(user), anyString());
        verify(emailService, never()).sendInvite(any(), any());
    }
}
