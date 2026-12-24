package com.viralgaraj.lms.security.mfa;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.OptionalLong;

import static org.assertj.core.api.Assertions.assertThat;

class TotpTest {

    private static final byte[] RFC_KEY = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

    @Test
    void rfc6238Sha1VectorsLastSixDigits() {
        assertThat(Totp.code(RFC_KEY, Totp.step(Instant.ofEpochSecond(59)))).isEqualTo("287082");
        assertThat(Totp.code(RFC_KEY, Totp.step(Instant.ofEpochSecond(1111111109)))).isEqualTo("081804");
        assertThat(Totp.code(RFC_KEY, Totp.step(Instant.ofEpochSecond(1111111111)))).isEqualTo("050471");
        assertThat(Totp.code(RFC_KEY, Totp.step(Instant.ofEpochSecond(1234567890)))).isEqualTo("005924");
        assertThat(Totp.code(RFC_KEY, Totp.step(Instant.ofEpochSecond(2000000000)))).isEqualTo("279037");
    }

    @Test
    void base32RoundTrip() {
        String b32 = Totp.base32Encode(RFC_KEY);
        assertThat(b32).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
        assertThat(Totp.base32Decode(b32)).isEqualTo(RFC_KEY);
        assertThat(Totp.base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq")).isEqualTo(RFC_KEY);
    }

    @Test
    void newSecretIs20BytesBase32() {
        String s = Totp.newSecret();
        assertThat(s).hasSize(32).matches("[A-Z2-7]+");
        assertThat(Totp.base32Decode(s)).hasSize(20);
        assertThat(Totp.newSecret()).isNotEqualTo(s);
    }

    @Test
    void acceptsAdjacentStepsOnly() {
        String secret = Totp.base32Encode(RFC_KEY);
        Instant now = Instant.ofEpochSecond(1_700_000_000L);
        long step = Totp.step(now);
        for (long d = -1; d <= 1; d++) {
            assertThat(Totp.verify(secret, Totp.code(RFC_KEY, step + d), now, null)).hasValue(step + d);
        }
        assertThat(Totp.verify(secret, Totp.code(RFC_KEY, step - 2), now, null)).isEmpty();
        assertThat(Totp.verify(secret, Totp.code(RFC_KEY, step + 2), now, null)).isEmpty();
    }

    @Test
    void rejectsReplayedStep() {
        String secret = Totp.base32Encode(RFC_KEY);
        Instant now = Instant.ofEpochSecond(1_700_000_000L);
        long step = Totp.step(now);
        String code = Totp.code(RFC_KEY, step);
        OptionalLong first = Totp.verify(secret, code, now, null);
        assertThat(first).hasValue(step);
        assertThat(Totp.verify(secret, code, now, step)).isEmpty();
        // an older step is no good either once a newer one was used
        assertThat(Totp.verify(secret, Totp.code(RFC_KEY, step - 1), now, step)).isEmpty();
    }

    @Test
    void rejectsNonNumeric() {
        String secret = Totp.base32Encode(RFC_KEY);
        Instant now = Instant.ofEpochSecond(59);
        assertThat(Totp.verify(secret, "28708a", now, null)).isEmpty();
        assertThat(Totp.verify(secret, "2870821", now, null)).isEmpty();
        assertThat(Totp.verify(secret, null, now, null)).isEmpty();
        assertThat(Totp.verify(secret, " 287 082 ", now, null)).hasValue(1L); // spaces are tolerated
    }

    @Test
    void otpauthUriFormat() {
        assertThat(Totp.otpauthUri("admin@acme.lk", "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")).isEqualTo(
                "otpauth://totp/LearnIQ:admin%40acme.lk?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
                        + "&issuer=LearnIQ&algorithm=SHA1&digits=6&period=30");
    }
}
