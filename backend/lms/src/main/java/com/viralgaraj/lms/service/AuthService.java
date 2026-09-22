package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.AwaitingApprovalException;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.common.exception.UnauthorizedException;
import com.viralgaraj.lms.domain.AuthToken;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.OAuthAccount;
import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuthTokenPurpose;
import com.viralgaraj.lms.domain.enums.Role;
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

    @Value("${app.mail.invite-ttl-seconds:604800}")
    private long inviteTtlSeconds;
    @Value("${app.mail.reset-ttl-seconds:3600}")
    private long resetTtlSeconds;
    @Value("${app.mail.email-change-ttl-seconds:1800}")
    private long emailChangeTtlSeconds;

    @Transactional
    public AuthResultResponse login(LoginRequest req, String userAgent, String ip) {
        User user = userRepository.findByEmailIgnoreCase(req.email())
                .orElseThrow(() -> new UnauthorizedException("Invalid email or password"));
        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new UnauthorizedException("Account is not active");
        }
        if (user.getPasswordHash() == null || !passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new UnauthorizedException("Invalid email or password");
        }
        // Checked after the password so an outsider can't probe which companies are deactivated.
        assertCompanyActive(user);
        user.setLastLoginAt(Instant.now());
        return issueTokens(user, userAgent, ip);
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

    @Transactional
    public AuthResultResponse oauthCallback(OAuthCallbackRequest req, String userAgent, String ip) {
        User user = userRepository.findByEmailIgnoreCase(req.email())
                .orElseThrow(() -> new AccessDeniedException("This account is not registered"));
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
        user.setLastLoginAt(Instant.now());
        return issueTokens(user, userAgent, ip);
    }

    /** Platform admins are exempt; everyone else needs their company to be active. */
    private static boolean isCompanyDeactivated(User user) {
        return user.getRole() != Role.ADMIN && user.getCompany() != null && !user.getCompany().isActive();
    }

    private static void assertCompanyActive(User user) {
        if (isCompanyDeactivated(user)) {
            throw new UnauthorizedException("Your company's access has been deactivated. Please contact your administrator.");
        }
    }

    @Transactional(readOnly = true)
    public UserResponse me(String email) {
        return userRepository.findByEmailIgnoreCase(email)
                .map(UserResponse::from)
                .orElseThrow(() -> ResourceNotFoundException.of("User", email));
    }

    @Transactional
    public AuthResultResponse refresh(String rawRefreshToken, String userAgent, String ip) {
        RefreshToken token = refreshTokenRepository.findByTokenHash(hash(rawRefreshToken))
                .orElseThrow(() -> new UnauthorizedException("Invalid refresh token"));
        if (!token.isActive()) {
            throw new UnauthorizedException("Refresh token expired or revoked");
        }
        assertCompanyActive(token.getUser());
        token.setRevokedAt(Instant.now()); // rotate
        return issueTokens(token.getUser(), userAgent, ip);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        refreshTokenRepository.findByTokenHash(hash(rawRefreshToken))
                .ifPresent(t -> t.setRevokedAt(Instant.now()));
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
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setStatus(UserStatus.ACTIVE);
        return issueTokens(user, null, null);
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
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        if (user.getStatus() == UserStatus.PENDING) {
            user.setStatus(UserStatus.ACTIVE);
        }
        refreshTokenRepository.revokeAllForUser(user, Instant.now());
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
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        refreshTokenRepository.revokeAllForUser(user, Instant.now());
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
    }

    /** Cancels an outstanding email-change request without touching the current email. */
    @Transactional
    public void cancelPendingEmail(java.util.UUID userId) {
        userRepository.findById(userId).ifPresent(user -> user.setPendingEmail(null));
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
        user.setEmail(newEmail);
        user.setPendingEmail(null);
        refreshTokenRepository.revokeAllForUser(user, Instant.now());
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private AuthResultResponse issueTokens(User user, String userAgent, String ip) {
        String accessToken = jwtService.generateAccessToken(user);
        String rawRefresh = randomToken();
        refreshTokenRepository.save(RefreshToken.builder()
                .user(user)
                .tokenHash(hash(rawRefresh))
                .expiresAt(Instant.now().plusSeconds(jwtProperties.refreshTokenTtlSeconds()))
                .userAgent(userAgent)
                .ip(ip)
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
