package com.viralgaraj.lms.security.mfa;

import org.junit.jupiter.api.Test;

import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;

class MfaCryptoTest {

    private static String key(int bytes, int fill) {
        byte[] k = new byte[bytes];
        java.util.Arrays.fill(k, (byte) fill);
        return Base64.getEncoder().encodeToString(k);
    }

    private final MfaCrypto crypto = new MfaCrypto(key(32, 7));

    @Test
    void roundTrip() {
        assertThat(crypto.enabled()).isTrue();
        assertThat(crypto.decrypt(crypto.encrypt("JBSWY3DPEHPK3PXP"))).hasValue("JBSWY3DPEHPK3PXP");
    }

    @Test
    void randomIvPerEncryption() {
        assertThat(crypto.encrypt("same")).isNotEqualTo(crypto.encrypt("same"));
    }

    @Test
    void tamperedCiphertextIsRejected() {
        byte[] raw = Base64.getDecoder().decode(crypto.encrypt("secret"));
        raw[raw.length - 1] ^= 1;
        assertThat(crypto.decrypt(Base64.getEncoder().encodeToString(raw))).isEmpty();
        assertThat(crypto.decrypt("not base64 !!")).isEmpty();
        assertThat(crypto.decrypt(null)).isEmpty();
    }

    @Test
    void blankKeyDisables() {
        assertThat(new MfaCrypto("").enabled()).isFalse();
        assertThat(new MfaCrypto(null).enabled()).isFalse();
    }

    @Test
    void wrongSizeOrGarbageKeyDisables() {
        assertThat(new MfaCrypto(key(16, 1)).enabled()).isFalse();
        assertThat(new MfaCrypto("%%%").enabled()).isFalse();
    }

    @Test
    void otherKeyCannotDecrypt() {
        assertThat(new MfaCrypto(key(32, 9)).decrypt(crypto.encrypt("secret"))).isEmpty();
    }
}
