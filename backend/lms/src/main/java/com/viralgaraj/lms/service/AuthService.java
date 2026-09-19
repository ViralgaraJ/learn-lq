package com.viralgaraj.lms.service;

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
    private final CompanyRepository companyRepository;
    private final DepartmentRepository departmentRepository;
    private final EmployeeScheduleRepository scheduleRepository;
    private final DeviceService deviceService;

    @Value("${app.mail.invite-ttl-seconds:604800}")
    private long inviteTtlSeconds;
    @Value("${app.mail.reset-ttl-seconds:3600}")
    private long resetTtlSeconds;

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
        deviceService.assertUnderDeviceLimit(user);
        user.setLastLoginAt(Instant.now());
        return issueTokens(user, userAgent, ip);
    }

    /**
     * Self-serve "Request Access": the requester's email domain is matched
     * against a registered company's {@code domain} so the account lands in
     * the right tenant without asking them to pick one. Creates a PENDING
     * user (visible to that company's admins to review) but does not send an
     * invite — an OAuth sign-in with a matching provider account activates it.
     */
    @Transactional
    public void register(RegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ConflictException("An account with this email already exists.");
        }
        String domain = email.substring(email.indexOf('@') + 1);
        Company company = companyRepository.findByDomainIgnoreCase(domain)
                .orElseThrow(() -> new BadRequestException(
                        "We couldn't match your email to a registered company. Please contact your administrator."));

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
                .department(department)
                .joinedAt(LocalDate.now())
                .build();
        User saved = userRepository.save(user);
        scheduleRepository.save(EmployeeSchedule.builder()
                .user(saved)
                .programStartDate(saved.getJoinedAt())
                .build());
    }

    @Transactional
    public AuthResultResponse oauthCallback(OAuthCallbackRequest req, String userAgent, String ip) {
        User user = userRepository.findByEmailIgnoreCase(req.email())
                .orElseThrow(() -> new AccessDeniedException("This account is not registered"));
        if (user.getStatus() == UserStatus.INACTIVE) {
            throw new AccessDeniedException("Account is not active");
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
        deviceService.assertUnderDeviceLimit(user);
        user.setLastLoginAt(Instant.now());
        return issueTokens(user, userAgent, ip);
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
        String raw = randomToken();
        authTokenRepository.save(AuthToken.builder()
                .user(user)
                .purpose(AuthTokenPurpose.INVITE)
                .tokenHash(hash(raw))
                .expiresAt(Instant.now().plusSeconds(inviteTtlSeconds))
                .build());
        emailService.sendInvite(user, raw);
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
