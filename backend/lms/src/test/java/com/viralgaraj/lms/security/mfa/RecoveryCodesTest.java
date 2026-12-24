package com.viralgaraj.lms.security.mfa;

import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class RecoveryCodesTest {

    @Test
    void tenDistinctWellFormedCodes() {
        List<String> codes = RecoveryCodes.generate();
        assertThat(codes).hasSize(10);
        assertThat(new HashSet<>(codes)).hasSize(10);
        assertThat(codes).allMatch(c -> c.matches("^[a-hjkmnp-z2-9]{5}-[a-hjkmnp-z2-9]{5}$"));
    }

    @Test
    void normalizeAcceptsLooseInput() {
        assertThat(RecoveryCodes.normalize(" ABCDE fghjk ")).isEqualTo("abcdefghjk");
        assertThat(RecoveryCodes.hash(" ABCDE fghjk ")).isEqualTo(RecoveryCodes.hash("abcde-fghjk"));
        assertThat(RecoveryCodes.hash("abcde-fghjk")).matches("[0-9a-f]{64}");
        assertThat(RecoveryCodes.hash("abcde-fghjm")).isNotEqualTo(RecoveryCodes.hash("abcde-fghjk"));
    }
}
