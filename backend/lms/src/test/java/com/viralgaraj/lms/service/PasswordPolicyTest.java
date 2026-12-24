package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.WeakPasswordException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PasswordPolicyTest {

    private static final String TOO_SHORT = "Password must be at least 10 characters.";
    private static final String TOO_LONG = "Password must be at most 64 characters.";
    private static final String TOO_MANY_BYTES = "Password is too long. Try a shorter one.";
    private static final String COMMON = "This password is too common. Choose something harder to guess.";
    private static final String HAS_EMAIL = "Password must not contain your email address.";

    private final PasswordPolicy policy = new PasswordPolicy();

    private void rejects(String password, String email, String message) {
        assertThatThrownBy(() -> policy.check(password, email))
                .isInstanceOf(WeakPasswordException.class)
                .hasMessage(message);
    }

    private void accepts(String password, String email) {
        assertThatCode(() -> policy.check(password, email)).doesNotThrowAnyException();
    }

    @Test
    void rejectsShorterThan10() {
        rejects("abcdefghi", "a@b.lk", TOO_SHORT);
    }

    @Test
    void accepts10() {
        accepts("orbitlamp7", "user@acme.lk");
    }

    @Test
    void rejectsOver64Chars() {
        rejects("orbit-lantern-".repeat(5), "user@acme.lk", TOO_LONG); // 70 chars
    }

    @Test
    void rejectsOver72Bytes() {
        String sinhala = "ශ්‍රී".repeat(6); // 5 code units × 6 = 30 chars, every char 3 bytes in UTF-8
        rejects(sinhala, "user@acme.lk", TOO_MANY_BYTES);
    }

    @Test
    void rejectsCommon() {
        rejects("1234567890", "user@acme.lk", COMMON);
    }

    @Test
    void commonCheckIgnoresCase() {
        rejects("QWERTYUIOP", "user@acme.lk", COMMON);
    }

    @Test
    void rejectsEmailLocalPart() {
        rejects("Kasun.Perera2026!", "kasun.perera@acme.lk", HAS_EMAIL);
    }

    @Test
    void shortLocalPartIgnored() {
        accepts("li-orbit-lamp-9", "li@acme.lk");
    }

    @Test
    void nullEmailSkipsEmailRule() {
        accepts("orbit-lantern-42", null);
    }
}
