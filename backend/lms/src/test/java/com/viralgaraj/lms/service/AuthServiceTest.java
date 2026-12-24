package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.SessionLimitException;
import com.viralgaraj.lms.common.exception.SessionRevokedException;
import com.viralgaraj.lms.domain.UserSession;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import java.util.List;
import java.util.UUID;
import static org.mockito.ArgumentMatchers.isNull;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.UnauthorizedException;
import com.viralgaraj.lms.common.exception.WeakPasswordException;
import com.viralgaraj.lms.common.exception.MfaCodeInvalidException;
import com.viralgaraj.lms.common.exception.TooManyRequestsException;
import com.viralgaraj.lms.domain.MfaChallenge;
import com.viralgaraj.lms.domain.enums.MfaPurpose;
import com.viralgaraj.lms.dto.AuthDtos.MfaLoginRequest;
import com.viralgaraj.lms.dto.AuthDtos.OAuthCallbackRequest;
import com.viralgaraj.lms.dto.AuthDtos.ChangePasswordRequest;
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
import com.viralgaraj.lms.dto.AuthDtos.RegenerateRecoveryCodesRequest;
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
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.doThrow;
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
    @Mock AccessRequestNotifier accessRequestNotifier;
    @Mock SessionService sessionService;

    @Mock AuditService auditService;
    @Mock MfaService mfaService;
    @Mock LoginThrottle loginThrottle;
    AuthService authService;
    private final Company acme = Fixtures.company("Acme");

    @BeforeEach
    void setup() {
        authService = new AuthService(userRepository, oauthAccountRepository, refreshTokenRepository,
                authTokenRepository, passwordEncoder, jwtService,
                new JwtProperties("secret", "iss", 3600, 100000), emailService, platformSettingsService,
                companyRepository, departmentRepository, scheduleRepository, accessRequestNotifier, sessionService,
                auditService, new PasswordPolicy(), mfaService, loginThrottle);
        ReflectionTestUtils.setField(authService, "inviteTtlSeconds", 604800L);
        ReflectionTestUtils.setField(authService, "resetTtlSeconds", 3600L);
        lenient().when(platformSettingsService.selfRegistrationEnabled()).thenReturn(true);
        lenient().when(jwtService.generateAccessToken(any(), any())).thenReturn("access-token");
        lenient().when(sessionService.start(any(), any(), any()))
                .thenAnswer(inv -> liveSession(inv.getArgument(0)));
        lenient().when(sessionService.start(any(), any(), any(), anyBoolean()))
                .thenAnswer(inv -> liveSession(inv.getArgument(0)));
        lenient().when(jwtService.getAccessTtlSeconds()).thenReturn(3600L);
    }

    private static UserSession liveSession(User user) {
        return UserSession.builder().id(UUID.randomUUID()).user(user)
                .createdAt(Instant.now()).lastSeenAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(3600)).build();
    }

    private RefreshToken tokenIn(UserSession session, Instant revokedAt) {
        return RefreshToken.builder().user(session.getUser()).session(session).tokenHash("hash")
                .expiresAt(Instant.now().plusSeconds(1000)).revokedAt(revokedAt).build();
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
    void deactivatedAccountWithAWrongPasswordGetsTheGenericMessage() {
        // The account's state must not be revealed to someone who doesn't know the password.
        User u = activeUser("h"); u.setStatus(UserStatus.INACTIVE);
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("wrong", "h")).thenReturn(false);
        assertThatThrownBy(() -> authService.login(new LoginRequest("a@x.com", "wrong"), "ua", "ip"))
                .isExactlyInstanceOf(UnauthorizedException.class).hasMessage("Invalid email or password");
    }

    @Test
    void deactivatedAccountWithTheRightPasswordIsToldItIsDeactivated() {
        User u = activeUser("h"); u.setStatus(UserStatus.INACTIVE);
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "h")).thenReturn(true);
        assertThatThrownBy(() -> authService.login(new LoginRequest("a@x.com", "pw"), "ua", "ip"))
                .isInstanceOf(com.viralgaraj.lms.common.exception.AccountUnavailableException.class)
                .hasMessageContaining("deactivated");
        verify(sessionService, never()).start(any(), any(), any(), anyBoolean());
    }

    private UserSession thirtyDaySession(User u) {
        UserSession s = liveSession(u);
        s.setExpiresAt(Instant.now().plus(java.time.Duration.ofDays(30)));
        when(sessionService.start(any(), any(), any(), anyBoolean())).thenReturn(s);
        return s;
    }

    @Test
    void signInWithoutRememberMeEndsAfterTwelveHours() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "h")).thenReturn(true);
        UserSession session = thirtyDaySession(u);

        authService.login(new LoginRequest("a@x.com", "pw", null, null, false), "ua", "ip");

        Instant limit = Instant.now().plus(AuthService.SHORT_SIGN_IN).plusSeconds(5);
        assertThat(session.getExpiresAt()).isBefore(limit);
        ArgumentCaptor<RefreshToken> saved = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(saved.capture());
        assertThat(saved.getValue().getExpiresAt()).isBefore(limit);
    }

    @Test
    void signInWithRememberMeKeepsThePolicyLifetime() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "h")).thenReturn(true);
        UserSession session = thirtyDaySession(u);

        authService.login(new LoginRequest("a@x.com", "pw", null, null, true), "ua", "ip");

        assertThat(session.getExpiresAt()).isAfter(Instant.now().plus(java.time.Duration.ofDays(29)));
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
        assertThatThrownBy(() -> authService.register(new RegisterRequest("A", "a@acme.com", acme.getId().toString(), null)))
                .isInstanceOf(com.viralgaraj.lms.common.exception.RegistrationDisabledException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerRejectsDuplicateEmail() {
        when(userRepository.existsByEmailIgnoreCase("a@acme.com")).thenReturn(true);

        assertThatThrownBy(() -> authService.register(new RegisterRequest("A", "a@acme.com", acme.getId().toString(), null)))
                .isInstanceOf(ConflictException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerRejectsUnknownCompany() {
        when(userRepository.existsByEmailIgnoreCase("a@x.com")).thenReturn(false);
        java.util.UUID unknown = java.util.UUID.randomUUID();
        when(companyRepository.findById(unknown)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.register(new RegisterRequest("A", "a@x.com", unknown.toString(), null)))
                .isInstanceOf(BadRequestException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerRejectsDeactivatedCompany() {
        acme.setActive(false);
        when(userRepository.existsByEmailIgnoreCase("a@acme.com")).thenReturn(false);
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));

        assertThatThrownBy(() -> authService.register(new RegisterRequest("A", "a@acme.com", acme.getId().toString(), null)))
                .isInstanceOf(BadRequestException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerCreatesPendingUserInChosenCompany() {
        when(userRepository.existsByEmailIgnoreCase("new.hire@acme.com")).thenReturn(false);
        when(companyRepository.findById(acme.getId())).thenReturn(Optional.of(acme));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        authService.register(new RegisterRequest("New Hire", "New.Hire@Acme.com", acme.getId().toString(), null));

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        User saved = captor.getValue();
        assertThat(saved.getEmail()).isEqualTo("new.hire@acme.com");
        assertThat(saved.getCompany()).isEqualTo(acme);
        assertThat(saved.getRole()).isEqualTo(Role.EMPLOYEE);
        assertThat(saved.getStatus()).isEqualTo(UserStatus.PENDING);
        verify(scheduleRepository).save(any());
        verify(emailService, never()).sendInvite(any(), any());
        // Notifying HR/admin is delegated to AccessRequestNotifier (see AccessRequestNotifierTest)
        // and runs in the background, so register() itself only needs to hand off to it.
        verify(accessRequestNotifier).notifyApprovers(saved);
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
        when(passwordEncoder.encode("orbit-lantern-42")).thenReturn("hashed");

        authService.acceptInvite(new InviteAcceptRequest("tok", "orbit-lantern-42"));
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
        when(passwordEncoder.encode("orbit-lantern-42")).thenReturn("newhash");

        authService.confirmPasswordReset(new PasswordResetConfirmRequest("tok", "orbit-lantern-42"));
        assertThat(u.getPasswordHash()).isEqualTo("newhash");
        verify(sessionService).revokeAllForUser(eq(u), eq(SessionRevokeReason.PASSWORD_CHANGED), any(), isNull());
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
    // Who actually gets emailed (active HR + admins, not the requester, not
    // inactive staff) is covered by AccessRequestNotifierTest; register() itself
    // only needs to flag the request and hand it off — see
    // registerCreatesPendingUserInChosenCompany above.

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

    // ── Device sessions ──────────────────────────────────────────────────────

    @Test
    void loginOpensASessionForTheBrowserAndPutsItInTheToken() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "h")).thenReturn(true);
        List<UUID> evict = List.of(UUID.randomUUID());

        authService.login(new LoginRequest("a@x.com", "pw", "device-1", evict), "Chrome UA", "1.2.3.4");

        ArgumentCaptor<SessionService.ClientInfo> client = ArgumentCaptor.forClass(SessionService.ClientInfo.class);
        verify(sessionService).start(eq(u), client.capture(), eq(evict), eq(false));
        assertThat(client.getValue()).isEqualTo(new SessionService.ClientInfo("device-1", "Chrome UA", "1.2.3.4"));
        ArgumentCaptor<RefreshToken> saved = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(saved.capture());
        assertThat(saved.getValue().getSession()).isNotNull();
        verify(jwtService).generateAccessToken(eq(u), eq(saved.getValue().getSession().getId()));
    }

    @Test
    void theSignInPageAsksBeforeTheDeviceLimitSignsADeviceOut() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "h")).thenReturn(true);

        authService.login(new LoginRequest("a@x.com", "pw", "device-1", null, true, true), "ua", "ip");

        verify(sessionService).start(eq(u), any(), any(), eq(true));
    }

    @Test
    void loginRefusedByTheDeviceLimitDoesNotRecordALastLogin() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("pw", "h")).thenReturn(true);
        when(sessionService.start(any(), any(), any(), anyBoolean())).thenThrow(SessionLimitException.blocked(1, List.of()));

        assertThatThrownBy(() -> authService.login(new LoginRequest("a@x.com", "pw"), "ua", "ip"))
                .isInstanceOf(SessionLimitException.class);
        assertThat(u.getLastLoginAt()).isNull();
        verify(refreshTokenRepository, never()).save(any());
    }

    @Test
    void oauthCheckOnlyRunsTheLimitCheckWithoutOpeningASession() {
        User u = activeUser("h");
        when(userRepository.findByEmailIgnoreCase(u.getEmail())).thenReturn(Optional.of(u));
        when(oauthAccountRepository.existsByUserAndProvider(u, "google")).thenReturn(true);

        var result = authService.oauthCallback(new com.viralgaraj.lms.dto.AuthDtos.OAuthCallbackRequest(
                u.getEmail(), "n", null, "google", "g", "device-1", true), "ua", "ip");

        verify(sessionService).assertCanStart(eq(u), any());
        verify(sessionService, never()).start(any(), any(), any());
        assertThat(result.accessToken()).isNull();
    }

    @Test
    void refreshRotatesInsideTheSameSession() {
        UserSession session = liveSession(activeUser("h"));
        RefreshToken token = tokenIn(session, null);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(token));

        authService.refresh("raw", "ua", "ip");

        assertThat(token.getRevokedAt()).isNotNull();
        ArgumentCaptor<RefreshToken> saved = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(saved.capture());
        assertThat(saved.getValue().getSession()).isSameAs(session);
        verify(sessionService, never()).start(any(), any(), any());
    }

    @Test
    void refreshTokenNeverOutlivesItsSession() {
        UserSession session = liveSession(activeUser("h"));
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(tokenIn(session, null)));

        authService.refresh("raw", "ua", "ip");

        ArgumentCaptor<RefreshToken> saved = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(saved.capture());
        assertThat(saved.getValue().getExpiresAt()).isEqualTo(session.getExpiresAt());
    }

    @Test
    void refreshWithAJustRotatedTokenIsToleratedForParallelRequests() {
        UserSession session = liveSession(activeUser("h"));
        when(refreshTokenRepository.findByTokenHash(anyString()))
                .thenReturn(Optional.of(tokenIn(session, Instant.now().minusSeconds(5))));

        assertThat(authService.refresh("raw", "ua", "ip").accessToken()).isEqualTo("access-token");
        verify(sessionService, never()).revoke(any(), any(), any());
    }

    @Test
    void reusingAnOldRotatedTokenEndsTheWholeSession() {
        UserSession session = liveSession(activeUser("h"));
        when(refreshTokenRepository.findByTokenHash(anyString()))
                .thenReturn(Optional.of(tokenIn(session, Instant.now().minusSeconds(600))));

        assertThatThrownBy(() -> authService.refresh("raw", "ua", "ip"))
                .isInstanceOf(SessionRevokedException.class)
                .extracting(e -> ((SessionRevokedException) e).getReason())
                .isEqualTo(SessionRevokeReason.REUSE_DETECTED);
        verify(sessionService).revoke(session, SessionRevokeReason.REUSE_DETECTED, null);
    }

    @Test
    void refreshInARevokedSessionReportsWhy() {
        UserSession session = liveSession(activeUser("h"));
        session.setRevokedAt(Instant.now());
        session.setRevokedReason(SessionRevokeReason.LIMIT_EVICTED);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(tokenIn(session, null)));

        assertThatThrownBy(() -> authService.refresh("raw", "ua", "ip"))
                .isInstanceOf(SessionRevokedException.class)
                .extracting(e -> ((SessionRevokedException) e).getReason())
                .isEqualTo(SessionRevokeReason.LIMIT_EVICTED);
    }

    @Test
    void refreshEndsTheSessionOfADeactivatedAccount() {
        User u = activeUser("h");
        UserSession session = liveSession(u);
        u.setStatus(UserStatus.INACTIVE);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(tokenIn(session, null)));

        assertThatThrownBy(() -> authService.refresh("raw", "ua", "ip")).isInstanceOf(SessionRevokedException.class);
        verify(sessionService).revoke(session, SessionRevokeReason.ACCOUNT_CHANGED, null);
    }

    @Test
    void logoutEndsTheDeviceSession() {
        UserSession session = liveSession(activeUser("h"));
        RefreshToken token = tokenIn(session, null);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(token));

        authService.logout("raw");

        verify(sessionService).revoke(eq(session), eq(SessionRevokeReason.LOGOUT), any());
    }

    @Test
    void acceptInviteOpensNoSession() {
        User pending = Fixtures.user(acme, Role.EMPLOYEE, "New Hire");
        AuthToken invite = AuthToken.builder().user(pending).purpose(AuthTokenPurpose.INVITE)
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).build();
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(invite));

        var result = authService.acceptInvite(new InviteAcceptRequest("tok", "orbit-lantern-42"));

        assertThat(result.accessToken()).isNull();
        verify(sessionService, never()).start(any(), any(), any());
    }

    // ── Password policy on every place a password is set ──────────────────────────

    private AuthToken usableToken(User user, AuthTokenPurpose purpose) {
        return AuthToken.builder().user(user).purpose(purpose)
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).build();
    }

    @Test
    void acceptInviteRejectsWeakPassword() {
        User pending = Fixtures.user(acme, Role.EMPLOYEE, "New Hire");
        pending.setStatus(UserStatus.PENDING);
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(usableToken(pending, AuthTokenPurpose.INVITE)));

        assertThatThrownBy(() -> authService.acceptInvite(new InviteAcceptRequest("tok", "12345678")))
                .isInstanceOf(WeakPasswordException.class);
        assertThat(pending.getStatus()).isEqualTo(UserStatus.PENDING);
        assertThat(pending.getPasswordHash()).isNull();
    }

    @Test
    void confirmResetRejectsWeakPassword() {
        User user = activeUser("oldhash");
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(usableToken(user, AuthTokenPurpose.PASSWORD_RESET)));

        assertThatThrownBy(() -> authService.confirmPasswordReset(new PasswordResetConfirmRequest("tok", "1234567890")))
                .isInstanceOf(WeakPasswordException.class);
        assertThat(user.getPasswordHash()).isEqualTo("oldhash");
        verify(sessionService, never()).revokeAllForUser(any(), any(), any(), any());
    }

    @Test
    void changePasswordRejectsWeakPassword() {
        User user = activeUser("oldhash");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("current-pass", "oldhash")).thenReturn(true);

        assertThatThrownBy(() -> authService.changePassword(user.getId(), new ChangePasswordRequest("current-pass", "qwertyuiop")))
                .isInstanceOf(WeakPasswordException.class);
        assertThat(user.getPasswordHash()).isEqualTo("oldhash");
        verify(sessionService, never()).revokeAllForUser(any(), any(), any(), any());
    }

    @Test
    void weakPasswordWithBadTokenStillReportsBadToken() {
        AuthToken used = AuthToken.builder().user(activeUser("h")).purpose(AuthTokenPurpose.INVITE)
                .tokenHash("h").expiresAt(Instant.now().plusSeconds(1000)).usedAt(Instant.now()).build();
        when(authTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(used));

        assertThatThrownBy(() -> authService.acceptInvite(new InviteAcceptRequest("tok", "pw")))
                .isInstanceOf(BadRequestException.class)
                .hasMessage("Invalid or expired token");
    }

    @Test
    void changePasswordChecksCurrentBeforePolicy() {
        User user = activeUser("oldhash");
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong", "oldhash")).thenReturn(false);

        assertThatThrownBy(() -> authService.changePassword(user.getId(), new ChangePasswordRequest("wrong", "pw")))
                .isInstanceOf(UnauthorizedException.class);
    }

    // ── Admin two-factor sign-in ──────────────────────────────────────────────────

    private User admin() {
        User a = activeUser("hash");
        a.setRole(Role.ADMIN);
        return a;
    }

    @Test
    void regenerateRecoveryCodesChecksThrottleFirst() {
        User a = admin();
        when(userRepository.findById(a.getId())).thenReturn(Optional.of(a));
        doThrow(new TooManyRequestsException("slow down")).when(loginThrottle).check(a.getEmail(), "1.2.3.4");

        assertThatThrownBy(() -> authService.regenerateRecoveryCodes(a.getId(),
                new RegenerateRecoveryCodesRequest("pw", "123456"), "1.2.3.4"))
                .isInstanceOf(TooManyRequestsException.class);
        verify(passwordEncoder, never()).matches(any(), any());
        verify(mfaService, never()).regenerateRecoveryCodes(any(), any());
    }

    @Test
    void regenerateRecoveryCodesCountsWrongPassword() {
        User a = admin();
        when(userRepository.findById(a.getId())).thenReturn(Optional.of(a));
        when(passwordEncoder.matches("wrong", "hash")).thenReturn(false);

        assertThatThrownBy(() -> authService.regenerateRecoveryCodes(a.getId(),
                new RegenerateRecoveryCodesRequest("wrong", "123456"), "1.2.3.4"))
                .isInstanceOf(UnauthorizedException.class);
        verify(loginThrottle).recordFailure(a.getEmail(), "1.2.3.4");
        verify(mfaService, never()).regenerateRecoveryCodes(any(), any());
    }

    @Test
    void regenerateRecoveryCodesCountsWrongCode() {
        User a = admin();
        when(userRepository.findById(a.getId())).thenReturn(Optional.of(a));
        when(passwordEncoder.matches("pw", "hash")).thenReturn(true);
        when(mfaService.regenerateRecoveryCodes(a, "000000")).thenThrow(new MfaCodeInvalidException("bad"));

        assertThatThrownBy(() -> authService.regenerateRecoveryCodes(a.getId(),
                new RegenerateRecoveryCodesRequest("pw", "000000"), "1.2.3.4"))
                .isInstanceOf(MfaCodeInvalidException.class);
        verify(loginThrottle).recordFailure(a.getEmail(), "1.2.3.4");
    }

    @Test
    void regenerateRecoveryCodesResetsThrottleOnSuccess() {
        User a = admin();
        when(userRepository.findById(a.getId())).thenReturn(Optional.of(a));
        when(passwordEncoder.matches("pw", "hash")).thenReturn(true);
        when(mfaService.regenerateRecoveryCodes(a, "123456")).thenReturn(java.util.List.of("a"));

        assertThat(authService.regenerateRecoveryCodes(a.getId(),
                new RegenerateRecoveryCodesRequest("pw", "123456"), "1.2.3.4")).containsExactly("a");
        verify(loginThrottle).recordSuccess(a.getEmail());
    }

    private MfaLoginRequest mfaReq(String code, String recovery) {
        return new MfaLoginRequest("tok", code, recovery, "dev-1", null, true, true);
    }

    @Test
    void adminLoginReturnsChallengeAndNoTokens() {
        User a = admin();
        when(userRepository.findByEmailIgnoreCase(a.getEmail())).thenReturn(Optional.of(a));
        when(passwordEncoder.matches("pw", "hash")).thenReturn(true);
        when(mfaService.startFor(a)).thenReturn(Optional.of(new MfaService.MfaStart(MfaPurpose.ENROLL, "tok", "otpauth://x", "SECRET")));

        var result = authService.login(new LoginRequest(a.getEmail(), "pw"), "ua", "ip");

        assertThat(result.mfa()).isEqualTo("ENROLL");
        assertThat(result.mfaToken()).isEqualTo("tok");
        assertThat(result.otpauthUri()).isEqualTo("otpauth://x");
        assertThat(result.secret()).isEqualTo("SECRET");
        assertThat(result.accessToken()).isNull();
        assertThat(result.refreshToken()).isNull();
        assertThat(result.user()).isNull();
        assertThat(a.getLastLoginAt()).isNull();
        verify(sessionService, never()).start(any(), any(), any());
        verify(sessionService, never()).start(any(), any(), any(), anyBoolean());
    }

    @Test
    void hrLoginUnchangedWhenMfaOn() {
        User hr = activeUser("hash");
        hr.setRole(Role.HR);
        when(userRepository.findByEmailIgnoreCase(hr.getEmail())).thenReturn(Optional.of(hr));
        when(passwordEncoder.matches("pw", "hash")).thenReturn(true);

        var result = authService.login(new LoginRequest(hr.getEmail(), "pw"), "ua", "ip");

        assertThat(result.mfa()).isNull();
        assertThat(result.accessToken()).isEqualTo("access-token");
    }

    @Test
    void loginMfaIssuesTokensAndMarksSessionVerified() {
        User a = admin();
        MfaChallenge c = MfaChallenge.builder().user(a).purpose(MfaPurpose.VERIFY).build();
        UserSession session = liveSession(a);
        when(mfaService.challengeUser("tok")).thenReturn(a);
        when(mfaService.pass("tok", "123456", null)).thenReturn(new MfaService.MfaPass(a, c, false, 10));
        when(sessionService.start(any(), any(), any(), anyBoolean())).thenReturn(session);

        var result = authService.loginMfa(mfaReq("123456", null), "ua", "ip");

        assertThat(result.accessToken()).isEqualTo("access-token");
        assertThat(result.recoveryCodesLeft()).isNull();
        assertThat(session.isMfaVerified()).isTrue();
        assertThat(a.getLastLoginAt()).isNotNull();
        verify(mfaService).markUsed(c);
        verify(loginThrottle).check(a.getEmail(), "ip");
        verify(loginThrottle).recordSuccess(a.getEmail());
    }

    @Test
    void sessionLimitAfterCodeKeepsChallengeVerified() {
        User a = admin();
        MfaChallenge c = MfaChallenge.builder().user(a).purpose(MfaPurpose.VERIFY).build();
        when(mfaService.challengeUser("tok")).thenReturn(a);
        when(mfaService.pass("tok", "123456", null)).thenReturn(new MfaService.MfaPass(a, c, false, 10));
        when(sessionService.start(any(), any(), any(), anyBoolean()))
                .thenThrow(com.viralgaraj.lms.common.exception.SessionLimitException.blocked(2, java.util.List.of()));

        assertThatThrownBy(() -> authService.loginMfa(mfaReq("123456", null), "ua", "ip"))
                .isInstanceOf(com.viralgaraj.lms.common.exception.SessionLimitException.class);
        verify(mfaService, never()).markUsed(any());
        verify(loginThrottle, never()).recordSuccess(any());
    }

    @Test
    void wrongCodeRecordsThrottleFailure() {
        User a = admin();
        when(mfaService.challengeUser("tok")).thenReturn(a);
        when(mfaService.pass("tok", "000000", null)).thenThrow(new MfaCodeInvalidException("nope"));

        assertThatThrownBy(() -> authService.loginMfa(mfaReq("000000", null), "ua", "ip"))
                .isInstanceOf(MfaCodeInvalidException.class);
        verify(loginThrottle).recordFailure(a.getEmail(), "ip");
        verify(sessionService, never()).start(any(), any(), any(), anyBoolean());
    }

    @Test
    void throttledBeforeCodeCheck() {
        User a = admin();
        when(mfaService.challengeUser("tok")).thenReturn(a);
        org.mockito.Mockito.doThrow(new TooManyRequestsException("slow down")).when(loginThrottle).check(a.getEmail(), "ip");

        assertThatThrownBy(() -> authService.loginMfa(mfaReq("123456", null), "ua", "ip"))
                .isInstanceOf(TooManyRequestsException.class);
        verify(mfaService, never()).pass(any(), any(), any());
    }

    @Test
    void recoveryCodeLoginReportsCodesLeft() {
        User a = admin();
        MfaChallenge c = MfaChallenge.builder().user(a).purpose(MfaPurpose.VERIFY).build();
        when(mfaService.challengeUser("tok")).thenReturn(a);
        when(mfaService.pass("tok", null, "abcde-fghjk")).thenReturn(new MfaService.MfaPass(a, c, true, 9));

        var result = authService.loginMfa(mfaReq(null, "abcde-fghjk"), "ua", "ip");

        assertThat(result.recoveryCodesLeft()).isEqualTo(9);
    }

    @Test
    void refreshRefusesUnverifiedAdminSession() {
        UserSession session = liveSession(admin());
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(tokenIn(session, null)));
        when(mfaService.enforced()).thenReturn(true);

        assertThatThrownBy(() -> authService.refresh("raw", "ua", "ip")).isInstanceOf(SessionRevokedException.class);
        verify(sessionService).revoke(session, SessionRevokeReason.ACCOUNT_CHANGED, null);
    }

    @Test
    void refreshKeepsVerifiedAdminSession() {
        UserSession session = liveSession(admin());
        session.setMfaVerified(true);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(tokenIn(session, null)));
        lenient().when(mfaService.enforced()).thenReturn(true);

        assertThat(authService.refresh("raw", "ua", "ip").accessToken()).isEqualTo("access-token");
    }

    @Test
    void refreshRefusesSessionlessAdminToken() {
        RefreshToken legacy = RefreshToken.builder().user(admin()).tokenHash("hash")
                .expiresAt(Instant.now().plusSeconds(1000)).build();
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(legacy));
        when(mfaService.enforced()).thenReturn(true);

        assertThatThrownBy(() -> authService.refresh("raw", "ua", "ip")).isInstanceOf(UnauthorizedException.class);
        verify(sessionService, never()).start(any(), any(), any());
    }

    @Test
    void refreshUnchangedForHr() {
        User hr = activeUser("h");
        hr.setRole(Role.HR);
        UserSession session = liveSession(hr);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(tokenIn(session, null)));
        lenient().when(mfaService.enforced()).thenReturn(true);

        assertThat(authService.refresh("raw", "ua", "ip").accessToken()).isEqualTo("access-token");
        verify(sessionService, never()).revoke(any(), any(), any());
    }

    @Test
    void oauthRefusesAdmin() {
        User a = admin();
        when(userRepository.findByEmailIgnoreCase(a.getEmail())).thenReturn(Optional.of(a));

        assertThatThrownBy(() -> authService.oauthCallback(
                new OAuthCallbackRequest(a.getEmail(), "Ad", null, "google", "g-1", "dev", null), "ua", "ip"))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class)
                .hasMessage("Admins sign in with email, password and authenticator code.");
        verify(sessionService, never()).start(any(), any(), any());
    }
}
