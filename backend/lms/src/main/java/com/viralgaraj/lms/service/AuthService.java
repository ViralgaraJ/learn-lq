package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.common.exception.AccountUnavailableException;
import com.viralgaraj.lms.common.exception.AwaitingApprovalException;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.common.exception.SessionLimitException;
import com.viralgaraj.lms.common.exception.SessionRevokedException;
import com.viralgaraj.lms.common.exception.UnauthorizedException;
import com.viralgaraj.lms.domain.AuthToken;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.OAuthAccount;
import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.UserSession;
import com.viralgaraj.lms.domain.enums.AuthTokenPurpose;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.AuthDtos.*;
import com.viralgaraj.lms.repository.AuthTokenRepository;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.DepartmentRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.OAuthAccountRepository;
import com.viralgaraj.lms.repository.RefreshTokenRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.JwtProperties;
import com.viralgaraj.lms.security.JwtService;
import com.viralgaraj.lms.service.SessionService.ClientInfo;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final OAuthAccountRepository oauthAccountRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final AuthTokenRepository authTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final JwtProperties jwtProperties;
    private final EmailService emailService;
    private final PlatformSettingsService platformSettingsService;
    private final CompanyRepository companyRepository;
    private final DepartmentRepository departmentRepository;
    private final EmployeeScheduleRepository scheduleRepository;
    private final AccessRequestNotifier accessRequestNotifier;
    private final SessionService sessionService;
    private final AuditService auditService;
    private final PasswordPolicy passwordPolicy;
    private final MfaService mfaService;
    private final LoginThrottle loginThrottle;

    /**
     * A refresh token that was rotated this recently may be presented again without
     * counting as theft: parallel requests from one browser can race to refresh.
     */
    static final java.time.Duration REFRESH_REUSE_GRACE = java.time.Duration.ofSeconds(60);
    /** How long a sign-in lasts when "Keep me signed in" is not ticked. */
    static final java.time.Duration SHORT_SIGN_IN = java.time.Duration.ofHours(12);

    @Value("${app.mail.invite-ttl-seconds:604800}")
    private long inviteTtlSeconds;
    @Value("${app.mail.reset-ttl-seconds:3600}")
    private long resetTtlSeconds;
    @Value("${app.mail.email-change-ttl-seconds:1800}")
    private long emailChangeTtlSeconds;

    @Transactional(noRollbackFor = SessionLimitException.class)
    public AuthResultResponse login(LoginRequest req, String userAgent, String ip) {
        User user = userRepository.findByEmailIgnoreCase(req.email())
                .orElseThrow(() -> new UnauthorizedException("Invalid email or password"));
        if (user.getPasswordHash() == null || !passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new UnauthorizedException("Invalid email or password");
        }
        // Account and company state are only revealed after the right password, so an
        // outsider can't use them to probe which emails exist or which companies are off.
        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new AccountUnavailableException(user.getStatus() == UserStatus.INACTIVE
                    ? "Your account has been deactivated. Please contact your HR team."
                    : "Your account isn't active yet. Please use the link in your invitation email.");
        }
        assertCompanyActive(user);
        // Admins: the password only opens a two-factor challenge; no session or tokens yet.
        java.util.Optional<MfaService.MfaStart> mfa = mfaService.startFor(user);
        if (mfa.isPresent()) {
            MfaService.MfaStart m = mfa.get();
            return new AuthResultResponse(null, null, null, 0, m.mode().name(), m.mfaToken(), m.otpauthUri(), m.secret(), null);
        }
        UserSession session = sessionService.start(user,
                new ClientInfo(req.deviceId(), userAgent, ip), req.evictSessionIds(),
                Boolean.TRUE.equals(req.confirmDeviceSignOut()));
        applyRememberMe(session, req.rememberMe());
        user.setLastLoginAt(Instant.now());
        return issueTokens(user, session);
    }

    private static void applyRememberMe(UserSession session, Boolean rememberMe) {
        if (Boolean.FALSE.equals(rememberMe)) {
            // Not "keep me signed in": the sign-in ends after a working day, whatever the
            // device policy allows. The refresh token never outlives its session.
            Instant shortEnd = Instant.now().plus(SHORT_SIGN_IN);
            if (session.getExpiresAt() == null || session.getExpiresAt().isAfter(shortEnd)) {
                session.setExpiresAt(shortEnd);
            }
        }
    }

    /**
     * Second step of an admin sign-in. Throttled with the same per-account counter as
     * passwords. A challenge whose code already passed needs none again, so the device-limit
     * retry (409, then evict and resend) works; it's only used up once tokens are issued.
     */
    @Transactional(noRollbackFor = {SessionLimitException.class, com.viralgaraj.lms.common.exception.MfaCodeInvalidException.class})
    public AuthResultResponse loginMfa(com.viralgaraj.lms.dto.AuthDtos.MfaLoginRequest req, String userAgent, String ip) {
        User user = mfaService.challengeUser(req.mfaToken());
        loginThrottle.check(user.getEmail(), ip);
        MfaService.MfaPass pass;
        try {
            pass = mfaService.pass(req.mfaToken(), req.code(), req.recoveryCode());
        } catch (com.viralgaraj.lms.common.exception.MfaCodeInvalidException wrong) {
            loginThrottle.recordFailure(user.getEmail(), ip);
            throw wrong;
        }
        UserSession session = sessionService.start(user,
                new ClientInfo(req.deviceId(), userAgent, ip), req.evictSessionIds(),
                Boolean.TRUE.equals(req.confirmDeviceSignOut()));
        applyRememberMe(session, req.rememberMe());
        session.setMfaVerified(true);
        mfaService.markUsed(pass.challenge());
        user.setLastLoginAt(Instant.now());
        loginThrottle.recordSuccess(user.getEmail());
        AuthResultResponse tokens = issueTokens(user, session);
        if (!pass.usedRecoveryCode()) {
            return tokens;
        }
        return new AuthResultResponse(tokens.user(), tokens.accessToken(), tokens.refreshToken(), tokens.expiresIn(),
                null, null, null, null, pass.recoveryCodesLeft());
    }

    /** First-time setup: confirms the new authenticator with a code; returns the recovery codes once. */
    @Transactional(noRollbackFor = com.viralgaraj.lms.common.exception.MfaCodeInvalidException.class)
    public java.util.List<String> confirmMfaEnrollment(com.viralgaraj.lms.dto.AuthDtos.MfaEnrollConfirmRequest req, String ip) {
        User user = mfaService.challengeUser(req.mfaToken());
        loginThrottle.check(user.getEmail(), ip);
        try {
            return mfaService.confirmEnrollment(req.mfaToken(), req.code());
        } catch (com.viralgaraj.lms.common.exception.MfaCodeInvalidException wrong) {
            loginThrottle.recordFailure(user.getEmail(), ip);
            throw wrong;
        }
    }

    @Transactional(readOnly = true)
    public com.viralgaraj.lms.dto.AuthDtos.MfaStatusResponse mfaStatus(java.util.UUID userId) {
        User user = requireAdmin(userId);
        MfaService.MfaStatus s = mfaService.status(user);
        return new com.viralgaraj.lms.dto.AuthDtos.MfaStatusResponse(s.enabled(), s.enabledAt(), s.recoveryCodesLeft());
    }

    /** New recovery codes for the signed-in admin: current password plus an app code. */
    @Transactional
    public java.util.List<String> regenerateRecoveryCodes(java.util.UUID userId,
                                                          com.viralgaraj.lms.dto.AuthDtos.RegenerateRecoveryCodesRequest req,
                                                          String ip) {
        User user = requireAdmin(userId);
        // Same per-account limit as sign-in, so a borrowed session can't guess the password or code.
        loginThrottle.check(user.getEmail(), ip);
        if (user.getPasswordHash() == null || !passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            loginThrottle.recordFailure(user.getEmail(), ip);
            throw new UnauthorizedException("Current password is incorrect");
        }
        java.util.List<String> codes;
        try {
            codes = mfaService.regenerateRecoveryCodes(user, req.code());
        } catch (com.viralgaraj.lms.common.exception.MfaCodeInvalidException e) {
            loginThrottle.recordFailure(user.getEmail(), ip);
            throw e;
        }
        loginThrottle.recordSuccess(user.getEmail());
        return codes;
    }

    private User requireAdmin(java.util.UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> ResourceNotFoundException.of("User", userId.toString()));
        if (user.getRole() != Role.ADMIN) {
            throw new AccessDeniedException("Two-factor settings are for administrators");
        }
        return user;
    }

    /**
     * Self-serve "Request Access": the requester picks their company from the
     * list rather than being matched by email domain, so any email address
     * (personal or work) can be used to ask for access. Creates a PENDING
     * EMPLOYEE flagged {@code awaitingApproval} and emails the company's HR
     * users and the platform admins. Nothing else happens until one of them
     * approves (which sends the set-password invite) or rejects the request —
     * that human review is the real gate, not the email address itself.
     */
    @Transactional
    public void register(RegisterRequest req) {
        if (!platformSettingsService.selfRegistrationEnabled()) {
            throw new com.viralgaraj.lms.common.exception.RegistrationDisabledException();
        }
        String email = req.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ConflictException("An account with this email already exists.");
        }
        Company company = resolveCompanyForRegistration(req.companyId());

        Department department = null;
        if (req.department() != null && !req.department().isBlank()) {
            department = departmentRepository.findByCompanyAndNameIgnoreCase(company, req.department())
                    .orElseGet(() -> departmentRepository.save(
                            Department.builder().company(company).name(req.department().trim()).build()));
        }

        User user = User.builder()
                .company(company)
                .email(email)
                .fullName(req.fullName().trim())
                .role(Role.EMPLOYEE)
                .status(UserStatus.PENDING)
                .awaitingApproval(true)
                .department(department)
                .joinedAt(LocalDate.now())
                .build();
        User saved = userRepository.save(user);
        scheduleRepository.save(EmployeeSchedule.builder()
                .user(saved)
                .programStartDate(saved.getJoinedAt())
                .build());
        // Fire-and-forget: real SMTP can take several seconds per recipient, and the
        // requester shouldn't sit on a spinner for it (a company with two HR contacts
        // plus an admin used to make this endpoint take 15+ seconds).
        accessRequestNotifier.notifyApprovers(saved);
    }

    private Company resolveCompanyForRegistration(String rawCompanyId) {
        UUID id;
        try {
            id = UUID.fromString(rawCompanyId);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Please choose your company from the list.");
        }
        Company company = companyRepository.findById(id)
                .orElseThrow(() -> new BadRequestException("Please choose your company from the list."));
        if (!company.isActive()) {
            throw new BadRequestException("This company's access has been deactivated. Please contact your administrator.");
        }
        return company;
    }

    @Transactional(noRollbackFor = SessionLimitException.class)
    public AuthResultResponse oauthCallback(OAuthCallbackRequest req, String userAgent, String ip) {
        User user = userRepository.findByEmailIgnoreCase(req.email())
                .orElseThrow(() -> new AccessDeniedException("This account is not registered"));
        if (user.getRole() == Role.ADMIN) {
            // Single sign-on can't ask for the authenticator code, so admins don't get it.
            throw new AccessDeniedException("Admins sign in with email, password and authenticator code.");
        }
        if (user.getStatus() == UserStatus.INACTIVE) {
            throw new AccessDeniedException("Account is not active");
        }
        if (isCompanyDeactivated(user)) {
            throw new AccessDeniedException("Company is deactivated");
        }
        if (user.getStatus() == UserStatus.PENDING && user.isAwaitingApproval()) {
            // A self-registered request must be approved first; OAuth can't skip that.
            throw new AwaitingApprovalException();
        }
        if (!oauthAccountRepository.existsByUserAndProvider(user, req.provider())) {
            oauthAccountRepository.save(OAuthAccount.builder()
                    .user(user)
                    .provider(req.provider())
                    .providerAccountId(req.providerAccountId())
                    .build());
        }
        // First OAuth sign-in activates a previously invited (PENDING) account.
        if (user.getStatus() == UserStatus.PENDING) {
            user.setStatus(UserStatus.ACTIVE);
        }
        ClientInfo client = new ClientInfo(req.deviceId(), userAgent, ip);
        if (Boolean.TRUE.equals(req.checkOnly())) {
            sessionService.assertCanStart(user, client);
            return new AuthResultResponse(UserResponse.from(user), null, null, 0);
        }
        UserSession session = sessionService.start(user, client, null);
        user.setLastLoginAt(Instant.now());
        return issueTokens(user, session);
    }

    /** Platform admins are exempt; everyone else needs their company to be active. */
    private static boolean isCompanyDeactivated(User user) {
        return user.getRole() != Role.ADMIN && user.getCompany() != null && !user.getCompany().isActive();
    }

    private static void assertCompanyActive(User user) {
        if (isCompanyDeactivated(user)) {
            throw new AccountUnavailableException("Your company's access has been deactivated. Please contact your administrator.");
        }
    }

    @Transactional(readOnly = true)
    public UserResponse me(java.util.UUID userId) {
        return userRepository.findById(userId)
                .map(UserResponse::from)
                .orElseThrow(() -> ResourceNotFoundException.of("User", userId));
    }

    /**
     * Rotates a refresh token inside its device session. Presenting a token that was
     * rotated more than {@link #REFRESH_REUSE_GRACE} ago means it was copied, so the
     * whole session is ended. Tokens from before sessions existed are moved into a
     * new session on their first refresh.
     */
    @Transactional(noRollbackFor = SessionRevokedException.class)
    public AuthResultResponse refresh(String rawRefreshToken, String userAgent, String ip) {
        RefreshToken token = refreshTokenRepository.findByTokenHash(hash(rawRefreshToken))
                .orElseThrow(() -> new UnauthorizedException("Invalid refresh token"));
        User user = token.getUser();
        Instant now = Instant.now();
        UserSession session = token.getSession();
        // Admin sessions from before two-factor (password only) don't carry on.
        boolean adminNeedsMfa = user.getRole() == Role.ADMIN && mfaService.enforced();

        if (session == null) {
            if (adminNeedsMfa) {
                throw new UnauthorizedException("Please sign in again");
            }
            if (!token.isActive()) {
                throw new UnauthorizedException("Refresh token expired or revoked");
            }
            assertCompanyActive(user);
            token.setRevokedAt(now);
            return issueTokens(user, sessionService.start(user, new ClientInfo(null, userAgent, ip), null));
        }

        if (!session.isActive()) {
            throw new SessionRevokedException(session.getRevokedReason() != null
                    ? session.getRevokedReason() : SessionRevokeReason.EXPIRED);
        }
        if (token.getRevokedAt() != null) {
            if (token.getRevokedAt().isBefore(now.minus(REFRESH_REUSE_GRACE))) {
                sessionService.revoke(session, SessionRevokeReason.REUSE_DETECTED, null);
                throw new SessionRevokedException(SessionRevokeReason.REUSE_DETECTED);
            }
        } else if (!token.getExpiresAt().isAfter(now)) {
            throw new SessionRevokedException(SessionRevokeReason.EXPIRED);
        }
        if (user.getStatus() != UserStatus.ACTIVE || isCompanyDeactivated(user)
                || (adminNeedsMfa && !session.isMfaVerified())) {
            sessionService.revoke(session, SessionRevokeReason.ACCOUNT_CHANGED, null);
            throw new SessionRevokedException(SessionRevokeReason.ACCOUNT_CHANGED);
        }
        if (token.getRevokedAt() == null) {
            token.setRevokedAt(now); // rotate
        }
        return issueTokens(user, session);
    }

    /** Ends the device session the refresh token belongs to (or just the token, for pre-session tokens). */
    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        refreshTokenRepository.findByTokenHash(hash(rawRefreshToken)).ifPresent(t -> {
            t.setRevokedAt(Instant.now());
            if (t.getSession() != null) {
                sessionService.revoke(t.getSession(), SessionRevokeReason.LOGOUT, t.getUser().getId());
            }
        });
    }

    /**
     * Issue an invite token for a freshly-created (PENDING) account and email a
     * link to set the first password. Called from the user/employee create flows.
     */
    @Transactional
    public void sendInvite(User user) {
        emailService.sendInvite(user, issueInviteToken(user));
    }

    /** Same set-password link, worded as "your access request was approved". */
    @Transactional
    public void sendApproval(User user) {
        emailService.sendApproval(user, issueInviteToken(user));
    }

    private String issueInviteToken(User user) {
        String raw = randomToken();
        authTokenRepository.save(AuthToken.builder()
                .user(user)
                .purpose(AuthTokenPurpose.INVITE)
                .tokenHash(hash(raw))
                .expiresAt(Instant.now().plusSeconds(inviteTtlSeconds))
                .build());
        return raw;
    }

    @Transactional
    public AuthResultResponse acceptInvite(InviteAcceptRequest req) {
        AuthToken token = consumeToken(req.token(), AuthTokenPurpose.INVITE);
        User user = token.getUser();
        passwordPolicy.check(req.password(), user.getEmail()); // after the link check; rollback keeps the link usable
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setStatus(UserStatus.ACTIVE);
        // No session here: the frontend signs in right after, which opens one for this browser.
        return new AuthResultResponse(UserResponse.from(user), null, null, 0);
    }

    @Transactional
    public void requestPasswordReset(PasswordResetRequest req) {
        // Always behave the same whether or not the account exists.
        userRepository.findByEmailIgnoreCase(req.email()).ifPresent(user -> {
            String raw = randomToken();
            authTokenRepository.save(AuthToken.builder()
                    .user(user)
                    .purpose(AuthTokenPurpose.PASSWORD_RESET)
                    .tokenHash(hash(raw))
                    .expiresAt(Instant.now().plusSeconds(resetTtlSeconds))
                    .build());
            emailService.sendPasswordReset(user, raw);
        });
    }

    @Transactional
    public void confirmPasswordReset(PasswordResetConfirmRequest req) {
        AuthToken token = consumeToken(req.token(), AuthTokenPurpose.PASSWORD_RESET);
        User user = token.getUser();
        passwordPolicy.check(req.password(), user.getEmail()); // after the link check; rollback keeps the link usable
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        if (user.getStatus() == UserStatus.PENDING) {
            user.setStatus(UserStatus.ACTIVE);
        }
        sessionService.revokeAllForUser(user, SessionRevokeReason.PASSWORD_CHANGED, user.getId(), null);
    }

    /**
     * Self-service password change from the logged-in Profile page. Revokes every
     * refresh token so other sessions (and this one, once its access token expires)
     * must sign in again with the new password.
     */
    @Transactional
    public void changePassword(java.util.UUID userId, ChangePasswordRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> ResourceNotFoundException.of("User", userId.toString()));
        if (user.getPasswordHash() == null || !passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw new UnauthorizedException("Current password is incorrect");
        }
        passwordPolicy.check(req.newPassword(), user.getEmail());
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        sessionService.revokeAllForUser(user, SessionRevokeReason.PASSWORD_CHANGED, user.getId(), null);
        auditService.record(AuditAction.PASSWORD_CHANGED, null,
                "Changed their password (every device was signed out)", null);
    }

    /**
     * Starts a self-service email change. The new address is held on the user as
     * {@code pendingEmail} until confirmed via the emailed link — the sign-in email
     * doesn't change yet, so a mistyped address never locks anyone out.
     */
    @Transactional
    public void requestEmailChange(java.util.UUID userId, ChangeEmailRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> ResourceNotFoundException.of("User", userId.toString()));
        if (user.getPasswordHash() == null || !passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw new UnauthorizedException("Current password is incorrect");
        }
        String newEmail = req.newEmail().trim().toLowerCase();
        if (newEmail.equalsIgnoreCase(user.getEmail())) {
            throw new BadRequestException("That's already your email address");
        }
        if (userRepository.existsByEmailIgnoreCase(newEmail)) {
            throw new ConflictException("An account with this email already exists");
        }
        user.setPendingEmail(newEmail);
        String raw = randomToken();
        authTokenRepository.save(AuthToken.builder()
                .user(user)
                .purpose(AuthTokenPurpose.EMAIL_CHANGE)
                .tokenHash(hash(raw))
                .expiresAt(Instant.now().plusSeconds(emailChangeTtlSeconds))
                .build());
        emailService.sendEmailChangeConfirmation(user, newEmail, raw);
        auditService.record(AuditAction.EMAIL_CHANGE_REQUESTED, null,
                "Asked to change their sign-in email to " + newEmail + " (waiting for confirmation)",
                AuditService.Details.create().change("Email", user.getEmail(), newEmail));
    }

    /** Cancels an outstanding email-change request without touching the current email. */
    @Transactional
    public void cancelPendingEmail(java.util.UUID userId) {
        userRepository.findById(userId).ifPresent(user -> {
            if (user.getPendingEmail() != null) {
                auditService.record(AuditAction.EMAIL_CHANGE_CANCELLED, null,
                        "Cancelled the change of their email to " + user.getPendingEmail(), null);
            }
            user.setPendingEmail(null);
        });
    }

    /**
     * Confirms an email change from the link sent to the new address. Not tied to the
     * caller's session (the link may be opened in a different browser), so this reads
     * identity from the token alone, the same as invite-accept and password-reset.
     */
    @Transactional
    public void confirmEmailChange(ConfirmEmailChangeRequest req) {
        AuthToken token = consumeToken(req.token(), AuthTokenPurpose.EMAIL_CHANGE);
        User user = token.getUser();
        String newEmail = user.getPendingEmail();
        if (newEmail == null) {
            throw new BadRequestException("This email change was already confirmed or cancelled");
        }
        if (userRepository.existsByEmailIgnoreCase(newEmail) && !newEmail.equalsIgnoreCase(user.getEmail())) {
            throw new ConflictException("An account with this email already exists");
        }
        String oldEmail = user.getEmail();
        user.setEmail(newEmail);
        user.setPendingEmail(null);
        auditService.recordAs(user, AuditAction.EMAIL_CHANGED, null,
                "Confirmed their new sign-in email " + newEmail,
                AuditService.Details.create().change("Email", oldEmail, newEmail));
        // Access tokens carry the old email; every device signs in again.
        sessionService.revokeAllForUser(user, SessionRevokeReason.ACCOUNT_CHANGED, user.getId(), null);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private AuthResultResponse issueTokens(User user, UserSession session) {
        String accessToken = jwtService.generateAccessToken(user, session.getId());
        String rawRefresh = randomToken();
        Instant expires = Instant.now().plusSeconds(jwtProperties.refreshTokenTtlSeconds());
        if (session.getExpiresAt() != null && session.getExpiresAt().isBefore(expires)) {
            expires = session.getExpiresAt(); // never outlive the session
        }
        refreshTokenRepository.save(RefreshToken.builder()
                .user(user)
                .session(session)
                .tokenHash(hash(rawRefresh))
                .expiresAt(expires)
                .userAgent(session.getUserAgent())
                .ip(session.getIp())
                .build());
        return new AuthResultResponse(UserResponse.from(user), accessToken, rawRefresh, jwtService.getAccessTtlSeconds());
    }

    private AuthToken consumeToken(String rawToken, AuthTokenPurpose purpose) {
        AuthToken token = authTokenRepository.findByTokenHash(hash(rawToken))
                .orElseThrow(() -> new BadRequestException("Invalid or expired token"));
        if (token.getPurpose() != purpose || !token.isUsable()) {
            throw new BadRequestException("Invalid or expired token");
        }
        token.setUsedAt(Instant.now());
        return token;
    }

    private static String randomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hash(String raw) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 not available", ex);
        }
    }
}
