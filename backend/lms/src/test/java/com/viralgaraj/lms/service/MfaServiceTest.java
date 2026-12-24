package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.MfaChallengeInvalidException;
import com.viralgaraj.lms.common.exception.MfaCodeInvalidException;
import com.viralgaraj.lms.common.exception.MfaMisconfiguredException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.MfaChallenge;
import com.viralgaraj.lms.domain.MfaRecoveryCode;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.MfaPurpose;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.repository.MfaChallengeRepository;
import com.viralgaraj.lms.repository.MfaRecoveryCodeRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.mfa.MfaCrypto;
import com.viralgaraj.lms.security.mfa.RecoveryCodes;
import com.viralgaraj.lms.security.mfa.Totp;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MfaServiceTest {

    private static final Instant NOW = Instant.ofEpochSecond(1_800_000_000L);
    private static final String KEY = Base64.getEncoder().encodeToString(new byte[32]);

    @Mock MfaChallengeRepository challenges;
    @Mock MfaRecoveryCodeRepository recoveryCodes;
    @Mock UserRepository users;

    private final MfaCrypto crypto = new MfaCrypto(KEY);
    private final Company acme = Fixtures.company("Acme");
    private final Map<String, MfaChallenge> store = new HashMap<>();
    private final List<MfaRecoveryCode> codeStore = new ArrayList<>();
    private Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private MfaService mfa;

    @BeforeEach
    void setup() {
        lenient().when(challenges.save(any())).thenAnswer(inv -> {
            MfaChallenge c = inv.getArgument(0);
            store.put(c.getTokenHash(), c);
            return c;
        });
        lenient().when(challenges.findByTokenHash(anyString()))
                .thenAnswer(inv -> Optional.ofNullable(store.get(inv.<String>getArgument(0))));
        lenient().when(challenges.findByUserIdAndUsedAtIsNull(any())).thenAnswer(inv -> store.values().stream()
                .filter(c -> c.getUser().getId().equals(inv.getArgument(0)) && c.getUsedAt() == null).toList());
        lenient().when(recoveryCodes.saveAll(any())).thenAnswer(inv -> {
            inv.<Iterable<MfaRecoveryCode>>getArgument(0).forEach(codeStore::add);
            return inv.getArgument(0);
        });
        lenient().when(recoveryCodes.findByUserIdAndUsedAtIsNull(any())).thenAnswer(inv -> codeStore.stream()
                .filter(c -> c.getUser().getId().equals(inv.getArgument(0)) && c.getUsedAt() == null).toList());
        lenient().when(recoveryCodes.countByUserIdAndUsedAtIsNull(any())).thenAnswer(inv -> codeStore.stream()
                .filter(c -> c.getUser().getId().equals(inv.getArgument(0)) && c.getUsedAt() == null).count());
        lenient().doAnswer(inv -> {
            codeStore.removeIf(c -> c.getUser().getId().equals(inv.getArgument(0)));
            return null;
        }).when(recoveryCodes).deleteByUserId(any());
        mfa = new MfaService(crypto, challenges, recoveryCodes, users, clock);
    }

    private User admin() {
        return Fixtures.user(acme, Role.ADMIN, "Ad Min");
    }

    /** An admin who already finished setup with {@code secret}. */
    private User enrolledAdmin(String secret) {
        User u = admin();
        u.setMfaSecretEnc(crypto.encrypt(secret));
        u.setMfaEnabledAt(NOW.minus(Duration.ofDays(1)));
        return u;
    }

    private static String codeAt(String secret, Instant t) {
        return Totp.code(Totp.base32Decode(secret), Totp.step(t));
    }

    @Test
    void nonAdminGetsNoChallenge() {
        assertThat(mfa.startFor(Fixtures.user(acme, Role.HR, "Hr Person"))).isEmpty();
        assertThat(store).isEmpty();
    }

    @Test
    void offWhenNoKeyAndNobodyEnrolled() {
        when(users.existsByMfaEnabledAtIsNotNull()).thenReturn(false);
        MfaService off = new MfaService(new MfaCrypto(""), challenges, recoveryCodes, users, clock);
        assertThat(off.startFor(admin())).isEmpty();
        assertThat(off.enforced()).isFalse();
    }

    @Test
    void misconfiguredWhenNoKeyButEnrolled() {
        when(users.existsByMfaEnabledAtIsNotNull()).thenReturn(true);
        MfaService off = new MfaService(new MfaCrypto(""), challenges, recoveryCodes, users, clock);
        assertThatThrownBy(() -> off.startFor(admin())).isInstanceOf(MfaMisconfiguredException.class);
        assertThat(off.enforced()).isTrue();
    }

    @Test
    void secretUnderAnotherKeyIsMisconfigured() {
        User u = admin();
        u.setMfaSecretEnc(new MfaCrypto(Base64.getEncoder().encodeToString(new byte[32]).replace('A', 'B'))
                .encrypt("JBSWY3DPEHPK3PXP"));
        u.setMfaEnabledAt(NOW);
        assertThatThrownBy(() -> mfa.startFor(u)).isInstanceOf(MfaMisconfiguredException.class);
    }

    @Test
    void adminWithoutSecretGetsEnroll() {
        User u = admin();
        MfaService.MfaStart start = mfa.startFor(u).orElseThrow();
        assertThat(start.mode()).isEqualTo(MfaPurpose.ENROLL);
        assertThat(start.otpauthUri()).startsWith("otpauth://totp/LearnIQ:").contains("secret=" + start.secret());
        MfaChallenge c = store.get(MfaService.tokenHash(start.mfaToken()));
        assertThat(c.getPurpose()).isEqualTo(MfaPurpose.ENROLL);
        assertThat(crypto.decrypt(c.getPendingSecretEnc())).hasValue(start.secret());
        assertThat(c.getExpiresAt()).isEqualTo(NOW.plus(Duration.ofMinutes(10)));
    }

    @Test
    void adminWithSecretGetsVerify() {
        MfaService.MfaStart start = mfa.startFor(enrolledAdmin(Totp.newSecret())).orElseThrow();
        assertThat(start.mode()).isEqualTo(MfaPurpose.VERIFY);
        assertThat(start.otpauthUri()).isNull();
        assertThat(start.secret()).isNull();
        assertThat(store.get(MfaService.tokenHash(start.mfaToken())).getExpiresAt()).isEqualTo(NOW.plus(Duration.ofMinutes(5)));
    }

    @Test
    void newChallengeRetiresOlderOpenOnes() {
        User u = enrolledAdmin(Totp.newSecret());
        MfaService.MfaStart first = mfa.startFor(u).orElseThrow();
        mfa.startFor(u).orElseThrow();
        assertThat(store.get(MfaService.tokenHash(first.mfaToken())).getUsedAt()).isEqualTo(NOW);
        assertThatThrownBy(() -> mfa.pass(first.mfaToken(), "000000", null))
                .isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void correctCodeVerifies() {
        String secret = Totp.newSecret();
        User u = enrolledAdmin(secret);
        MfaService.MfaStart start = mfa.startFor(u).orElseThrow();
        MfaService.MfaPass pass = mfa.pass(start.mfaToken(), codeAt(secret, NOW), null);
        assertThat(pass.user()).isSameAs(u);
        assertThat(pass.usedRecoveryCode()).isFalse();
        assertThat(pass.challenge().getVerifiedAt()).isEqualTo(NOW);
        assertThat(u.getMfaLastStep()).isEqualTo(Totp.step(NOW));
    }

    @Test
    void wrongCodeCounts() {
        String secret = Totp.newSecret();
        MfaService.MfaStart start = mfa.startFor(enrolledAdmin(secret)).orElseThrow();
        String wrong = codeAt(secret, NOW.plus(Duration.ofMinutes(10)));
        assertThatThrownBy(() -> mfa.pass(start.mfaToken(), wrong, null)).isInstanceOf(MfaCodeInvalidException.class);
        assertThat(store.get(MfaService.tokenHash(start.mfaToken())).getFailedAttempts()).isEqualTo(1);
    }

    @Test
    void fifthWrongCodeKillsChallenge() {
        String secret = Totp.newSecret();
        MfaService.MfaStart start = mfa.startFor(enrolledAdmin(secret)).orElseThrow();
        for (int i = 0; i < 5; i++) {
            assertThatThrownBy(() -> mfa.pass(start.mfaToken(), "000000".equals(codeAt(secret, NOW)) ? "111111" : "000000", null))
                    .isInstanceOf(MfaCodeInvalidException.class);
        }
        assertThatThrownBy(() -> mfa.pass(start.mfaToken(), codeAt(secret, NOW), null))
                .isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void expiredChallengeInvalid() {
        String secret = Totp.newSecret();
        MfaService.MfaStart start = mfa.startFor(enrolledAdmin(secret)).orElseThrow();
        Instant later = NOW.plus(Duration.ofMinutes(6));
        MfaService lateService = new MfaService(crypto, challenges, recoveryCodes, users, Clock.fixed(later, ZoneOffset.UTC));
        assertThatThrownBy(() -> lateService.pass(start.mfaToken(), codeAt(secret, later), null))
                .isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void unknownTokenInvalid() {
        assertThatThrownBy(() -> mfa.pass("nope", "123456", null)).isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void deactivatedAdminChallengeInvalid() {
        String secret = Totp.newSecret();
        User u = enrolledAdmin(secret);
        MfaService.MfaStart start = mfa.startFor(u).orElseThrow();
        u.setStatus(com.viralgaraj.lms.domain.enums.UserStatus.INACTIVE);
        assertThatThrownBy(() -> mfa.pass(start.mfaToken(), codeAt(secret, NOW), null))
                .isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void verifiedChallengeNeedsNoCode() {
        String secret = Totp.newSecret();
        MfaService.MfaStart start = mfa.startFor(enrolledAdmin(secret)).orElseThrow();
        mfa.pass(start.mfaToken(), codeAt(secret, NOW), null);
        assertThat(mfa.pass(start.mfaToken(), null, null).challenge().getVerifiedAt()).isEqualTo(NOW);
    }

    @Test
    void usedChallengeInvalid() {
        String secret = Totp.newSecret();
        MfaService.MfaStart start = mfa.startFor(enrolledAdmin(secret)).orElseThrow();
        MfaService.MfaPass pass = mfa.pass(start.mfaToken(), codeAt(secret, NOW), null);
        mfa.markUsed(pass.challenge());
        assertThatThrownBy(() -> mfa.pass(start.mfaToken(), null, null)).isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void recoveryCodeWorksOnce() {
        String secret = Totp.newSecret();
        User u = enrolledAdmin(secret);
        List<String> plain = mfa.replaceRecoveryCodes(u);
        MfaService.MfaStart first = mfa.startFor(u).orElseThrow();
        MfaService.MfaPass pass = mfa.pass(first.mfaToken(), null, " " + plain.get(0).toUpperCase().replace("-", " ") + " ");
        assertThat(pass.usedRecoveryCode()).isTrue();
        assertThat(pass.recoveryCodesLeft()).isEqualTo(9);

        MfaService.MfaStart second = mfa.startFor(u).orElseThrow();
        assertThatThrownBy(() -> mfa.pass(second.mfaToken(), null, plain.get(0)))
                .isInstanceOf(MfaCodeInvalidException.class);
    }

    @Test
    void recoveryCodeNotAcceptedForEnroll() {
        User u = admin();
        codeStore.add(MfaRecoveryCode.builder().id(UUID.randomUUID()).user(u).codeHash(RecoveryCodes.hash("abcde-fghjk")).build());
        MfaService.MfaStart start = mfa.startFor(u).orElseThrow();
        assertThatThrownBy(() -> mfa.pass(start.mfaToken(), null, "abcde-fghjk")).isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void confirmEnrollmentEnablesAndReturns10Codes() {
        User u = admin();
        MfaService.MfaStart start = mfa.startFor(u).orElseThrow();
        List<String> codes = mfa.confirmEnrollment(start.mfaToken(), codeAt(start.secret(), NOW));
        assertThat(codes).hasSize(10);
        assertThat(u.getMfaEnabledAt()).isEqualTo(NOW);
        assertThat(crypto.decrypt(u.getMfaSecretEnc())).hasValue(start.secret());
        assertThat(codeStore).hasSize(10).allMatch(c -> c.getCodeHash().length() == 64);
        // the verified challenge then signs in without a code
        assertThat(mfa.pass(start.mfaToken(), null, null).user()).isSameAs(u);
        // a second confirm on the same challenge does not mint more codes
        assertThatThrownBy(() -> mfa.confirmEnrollment(start.mfaToken(), codeAt(start.secret(), NOW)))
                .isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void confirmEnrollmentRejectsVerifyChallenge() {
        String secret = Totp.newSecret();
        MfaService.MfaStart start = mfa.startFor(enrolledAdmin(secret)).orElseThrow();
        assertThatThrownBy(() -> mfa.confirmEnrollment(start.mfaToken(), codeAt(secret, NOW)))
                .isInstanceOf(MfaChallengeInvalidException.class);
    }

    @Test
    void enrollChallengeCannotSignInBeforeConfirm() {
        User u = admin();
        MfaService.MfaStart start = mfa.startFor(u).orElseThrow();
        // Even the right code must not sign in until setup is confirmed (or 2FA could be skipped forever).
        assertThatThrownBy(() -> mfa.pass(start.mfaToken(), codeAt(start.secret(), NOW), null))
                .isInstanceOf(MfaChallengeInvalidException.class);
        assertThat(u.getMfaEnabledAt()).isNull();
        // Confirming still works afterwards, and then the challenge signs in.
        assertThat(mfa.confirmEnrollment(start.mfaToken(), codeAt(start.secret(), NOW))).hasSize(10);
        assertThat(mfa.pass(start.mfaToken(), null, null).user()).isSameAs(u);
    }

    @Test
    void regenerateNeedsValidCode() {
        String secret = Totp.newSecret();
        User u = enrolledAdmin(secret);
        mfa.replaceRecoveryCodes(u);
        assertThatThrownBy(() -> mfa.regenerateRecoveryCodes(u, "000000".equals(codeAt(secret, NOW)) ? "111111" : "000000"))
                .isInstanceOf(MfaCodeInvalidException.class);
        List<String> fresh = mfa.regenerateRecoveryCodes(u, codeAt(secret, NOW));
        assertThat(fresh).hasSize(10);
        assertThat(codeStore).hasSize(10);
        assertThat(mfa.status(u).recoveryCodesLeft()).isEqualTo(10);
        assertThat(mfa.status(u).enabled()).isTrue();
    }

    @Test
    void codeCannotBeReusedAcrossChallenges() {
        String secret = Totp.newSecret();
        User u = enrolledAdmin(secret);
        String code = codeAt(secret, NOW);
        mfa.pass(mfa.startFor(u).orElseThrow().mfaToken(), code, null);
        MfaService.MfaStart second = mfa.startFor(u).orElseThrow();
        assertThatThrownBy(() -> mfa.pass(second.mfaToken(), code, null)).isInstanceOf(MfaCodeInvalidException.class);
    }

    @Test
    void challengeUserReturnsTheAdmin() {
        User u = enrolledAdmin(Totp.newSecret());
        assertThat(mfa.challengeUser(mfa.startFor(u).orElseThrow().mfaToken())).isSameAs(u);
        assertThatThrownBy(() -> mfa.challengeUser("nope")).isInstanceOf(MfaChallengeInvalidException.class);
    }
}
