package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.MfaChallengeInvalidException;
import com.viralgaraj.lms.common.exception.MfaCodeInvalidException;
import com.viralgaraj.lms.common.exception.MfaMisconfiguredException;
import com.viralgaraj.lms.domain.MfaChallenge;
import com.viralgaraj.lms.domain.MfaRecoveryCode;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.MfaPurpose;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.repository.MfaChallengeRepository;
import com.viralgaraj.lms.repository.MfaRecoveryCodeRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.mfa.MfaCrypto;
import com.viralgaraj.lms.security.mfa.RecoveryCodes;
import com.viralgaraj.lms.security.mfa.Totp;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.OptionalLong;

/**
 * Two-factor sign-in for platform admins (authenticator app). The password step gets a
 * short-lived, single-use challenge from {@link #startFor}; {@link #pass} checks the code
 * against it; AuthService turns a passed challenge into a session. Admin events go to the
 * application log: the audit log only records HR (it backs the HR Activity page).
 */
@Slf4j
@Service
public class MfaService {

    static final Duration VERIFY_TTL = Duration.ofMinutes(5);
    static final Duration ENROLL_TTL = Duration.ofMinutes(10);
    static final int MAX_FAILED_CODES = 5;

    static final String CHALLENGE_INVALID = "Your sign-in timed out. Please sign in again.";
    static final String CODE_INVALID = "That code didn't work. Check the time on your phone and try again.";
    static final String MISCONFIGURED = "Two-factor sign-in is misconfigured. Contact support.";

    private static final SecureRandom RANDOM = new SecureRandom();

    private final MfaCrypto crypto;
    private final MfaChallengeRepository challenges;
    private final MfaRecoveryCodeRepository recoveryCodes;
    private final UserRepository users;
    private final Clock clock;

    @Autowired
    public MfaService(MfaCrypto crypto, MfaChallengeRepository challenges,
                      MfaRecoveryCodeRepository recoveryCodes, UserRepository users) {
        this(crypto, challenges, recoveryCodes, users, Clock.systemUTC());
    }

    MfaService(MfaCrypto crypto, MfaChallengeRepository challenges,
               MfaRecoveryCodeRepository recoveryCodes, UserRepository users, Clock clock) {
        this.crypto = crypto;
        this.challenges = challenges;
        this.recoveryCodes = recoveryCodes;
        this.users = users;
        this.clock = clock;
        if (!crypto.enabled()) {
            log.warn("MFA_ENCRYPTION_KEY is not set: admins sign in with a password only until it is");
        }
    }

    public record MfaStart(MfaPurpose mode, String mfaToken, String otpauthUri, String secret) {
    }

    public record MfaPass(User user, MfaChallenge challenge, boolean usedRecoveryCode, int recoveryCodesLeft) {
    }

    public record MfaStatus(boolean enabled, Instant enabledAt, int recoveryCodesLeft) {
    }

    /**
     * True when admins must pass two-factor: the key is set, or someone already set it up
     * (then a missing key must fail closed, never fall back to password-only).
     */
    public boolean enforced() {
        return crypto.enabled() || users.existsByMfaEnabledAtIsNotNull();
    }

    /** The challenge for an admin who just gave the right password; empty for everyone else. */
    @Transactional
    public Optional<MfaStart> startFor(User user) {
        if (user.getRole() != Role.ADMIN) {
            return Optional.empty();
        }
        if (!crypto.enabled()) {
            if (users.existsByMfaEnabledAtIsNotNull()) {
                log.error("Admin sign-in refused for user {}: two-factor is set up but MFA_ENCRYPTION_KEY is missing or invalid", user.getId());
                throw new MfaMisconfiguredException(MISCONFIGURED);
            }
            log.warn("Admin {} signed in with a password only: MFA_ENCRYPTION_KEY is not set", user.getId());
            return Optional.empty();
        }
        Instant now = clock.instant();
        for (MfaChallenge open : challenges.findByUserIdAndUsedAtIsNull(user.getId())) {
            open.setUsedAt(now); // only the newest challenge works
        }
        String raw = randomToken();
        if (user.getMfaEnabledAt() != null) {
            if (crypto.decrypt(user.getMfaSecretEnc()).isEmpty()) {
                log.error("Admin sign-in refused for user {}: their two-factor secret can't be decrypted (key changed?); reset it per the runbook", user.getId());
                throw new MfaMisconfiguredException(MISCONFIGURED);
            }
            challenges.save(MfaChallenge.builder().user(user).tokenHash(tokenHash(raw)).purpose(MfaPurpose.VERIFY)
                    .expiresAt(now.plus(VERIFY_TTL)).build());
            return Optional.of(new MfaStart(MfaPurpose.VERIFY, raw, null, null));
        }
        String secret = Totp.newSecret();
        challenges.save(MfaChallenge.builder().user(user).tokenHash(tokenHash(raw)).purpose(MfaPurpose.ENROLL)
                .pendingSecretEnc(crypto.encrypt(secret)).expiresAt(now.plus(ENROLL_TTL)).build());
        return Optional.of(new MfaStart(MfaPurpose.ENROLL, raw, Totp.otpauthUri(user.getEmail(), secret), secret));
    }

    /**
     * Checks {@code code} (or, for VERIFY, a recovery code) against the challenge. A challenge
     * that already passed needs no code again (the device-limit retry). Wrong codes are counted
     * on the challenge, so this must not roll back on {@link MfaCodeInvalidException}.
     */
    @Transactional(noRollbackFor = MfaCodeInvalidException.class)
    public MfaPass pass(String rawToken, String code, String recoveryCode) {
        MfaChallenge c = load(rawToken);
        // A setup challenge signs in only after /auth/mfa/enroll/confirm turned 2FA on; otherwise an
        // admin could answer the pending secret's code at every sign-in and never finish enrolling.
        if (c.getPurpose() == MfaPurpose.ENROLL && c.getVerifiedAt() == null) {
            throw new MfaChallengeInvalidException(CHALLENGE_INVALID);
        }
        return passLoaded(c, code, recoveryCode);
    }

    /**
     * First setup: proves the new secret with a code, turns two-factor on and returns the 10
     * recovery codes (shown once). The challenge then signs in without another code.
     */
    @Transactional(noRollbackFor = MfaCodeInvalidException.class)
    public List<String> confirmEnrollment(String rawToken, String code) {
        MfaChallenge c = load(rawToken);
        if (c.getPurpose() != MfaPurpose.ENROLL || c.getVerifiedAt() != null) {
            throw new MfaChallengeInvalidException(CHALLENGE_INVALID);
        }
        User user = passLoaded(c, code, null).user();
        user.setMfaSecretEnc(c.getPendingSecretEnc());
        user.setMfaEnabledAt(clock.instant());
        log.info("Admin {} turned on two-factor sign-in", user.getId());
        return replaceRecoveryCodes(user);
    }

    /** The admin a still-usable challenge belongs to (to throttle by account before checking the code). */
    @Transactional(readOnly = true)
    public User challengeUser(String rawToken) {
        return load(rawToken).getUser();
    }

    @Transactional
    public void markUsed(MfaChallenge c) {
        c.setUsedAt(clock.instant());
    }

    @Transactional(readOnly = true)
    public MfaStatus status(User user) {
        return new MfaStatus(user.getMfaEnabledAt() != null, user.getMfaEnabledAt(),
                (int) recoveryCodes.countByUserIdAndUsedAtIsNull(user.getId()));
    }

    /** New set of 10 recovery codes (the old ones stop working); needs a current app code. */
    @Transactional
    public List<String> regenerateRecoveryCodes(User user, String code) {
        String secret = user.getMfaEnabledAt() == null ? null : crypto.decrypt(user.getMfaSecretEnc()).orElse(null);
        if (secret == null) {
            throw new MfaMisconfiguredException(MISCONFIGURED);
        }
        OptionalLong step = Totp.verify(secret, code, clock.instant(), user.getMfaLastStep());
        if (step.isEmpty()) {
            throw new MfaCodeInvalidException(CODE_INVALID);
        }
        user.setMfaLastStep(step.getAsLong());
        log.info("Admin {} made new recovery codes", user.getId());
        return replaceRecoveryCodes(user);
    }

    /** Replaces the user's recovery codes; returns the plain codes (never stored). */
    @Transactional
    public List<String> replaceRecoveryCodes(User user) {
        recoveryCodes.deleteByUserId(user.getId());
        List<String> plain = RecoveryCodes.generate();
        recoveryCodes.saveAll(plain.stream()
                .map(p -> MfaRecoveryCode.builder().user(user).codeHash(RecoveryCodes.hash(p)).build())
                .toList());
        return plain;
    }

    @Scheduled(cron = "0 40 3 * * *")
    @Transactional
    public void purgeExpiredChallenges() {
        challenges.deleteExpiredBefore(clock.instant().minus(Duration.ofDays(1)));
    }

    private MfaChallenge load(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new MfaChallengeInvalidException(CHALLENGE_INVALID);
        }
        MfaChallenge c = challenges.findByTokenHash(tokenHash(rawToken))
                .orElseThrow(() -> new MfaChallengeInvalidException(CHALLENGE_INVALID));
        User user = c.getUser();
        if (c.getUsedAt() != null || !c.getExpiresAt().isAfter(clock.instant())
                || c.getFailedAttempts() >= MAX_FAILED_CODES
                || user.getRole() != Role.ADMIN || user.getStatus() != UserStatus.ACTIVE) {
            throw new MfaChallengeInvalidException(CHALLENGE_INVALID);
        }
        return c;
    }

    private MfaPass passLoaded(MfaChallenge c, String code, String recoveryCode) {
        User user = c.getUser();
        if (c.getVerifiedAt() != null) {
            return new MfaPass(user, c, false, codesLeft(user));
        }
        Instant now = clock.instant();
        String secret = crypto.decrypt(c.getPurpose() == MfaPurpose.ENROLL ? c.getPendingSecretEnc() : user.getMfaSecretEnc())
                .orElseThrow(() -> new MfaMisconfiguredException(MISCONFIGURED));
        OptionalLong step = Totp.verify(secret, code, now, user.getMfaLastStep());
        if (step.isPresent()) {
            user.setMfaLastStep(step.getAsLong());
            c.setVerifiedAt(now);
            return new MfaPass(user, c, false, codesLeft(user));
        }
        if (c.getPurpose() == MfaPurpose.VERIFY && recoveryCode != null && !recoveryCode.isBlank()) {
            String hash = RecoveryCodes.hash(recoveryCode);
            Optional<MfaRecoveryCode> match = recoveryCodes.findByUserIdAndUsedAtIsNull(user.getId()).stream()
                    .filter(r -> MessageDigest.isEqual(r.getCodeHash().getBytes(StandardCharsets.US_ASCII),
                            hash.getBytes(StandardCharsets.US_ASCII)))
                    .findFirst();
            if (match.isPresent()) {
                match.get().setUsedAt(now);
                c.setVerifiedAt(now);
                int left = codesLeft(user);
                log.info("Admin {} signed in with a recovery code ({} left)", user.getId(), left);
                return new MfaPass(user, c, true, left);
            }
        }
        c.setFailedAttempts(c.getFailedAttempts() + 1);
        challenges.save(c);
        log.warn("Wrong two-factor code for admin {} (attempt {} on this sign-in)", user.getId(), c.getFailedAttempts());
        throw new MfaCodeInvalidException(CODE_INVALID);
    }

    private int codesLeft(User user) {
        return (int) recoveryCodes.countByUserIdAndUsedAtIsNull(user.getId());
    }

    private static String randomToken() {
        byte[] b = new byte[32];
        RANDOM.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    static String tokenHash(String raw) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
