package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.WeakPasswordException;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Rules for a newly chosen password (invite accept, password reset, change password).
 * Length plus a common-password block, no "must contain a symbol" rules, following NIST
 * SP 800-63B. Existing passwords are never re-checked at sign-in.
 *
 * <p>The list is the NCSC/HIBP 100k most-used passwords, kept to the 10–64 character ones
 * (shorter ones are refused by length anyway), lowercased.
 */
@Component
public class PasswordPolicy {

    public static final int MIN_LENGTH = 10;
    public static final int MAX_LENGTH = 64;
    /** bcrypt only reads the first 72 bytes; longer input is refused rather than silently cut. */
    static final int MAX_BYTES = 72;
    private static final int MIN_EMAIL_NAME = 4;
    private static final String LIST = "/security/common-passwords.txt";

    private final Set<String> common;

    public PasswordPolicy() {
        this.common = load();
    }

    /** Throws {@link WeakPasswordException} with a message fit to show the user. {@code email} may be null. */
    public void check(String password, String email) {
        String pw = password == null ? "" : password;
        if (pw.length() < MIN_LENGTH) {
            throw new WeakPasswordException("Password must be at least " + MIN_LENGTH + " characters.");
        }
        if (pw.length() > MAX_LENGTH) {
            throw new WeakPasswordException("Password must be at most " + MAX_LENGTH + " characters.");
        }
        // Sinhala/Tamil letters take 3 bytes each, so this can trip well under 64 characters.
        if (pw.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            throw new WeakPasswordException("Password is too long. Try a shorter one.");
        }
        String lower = pw.toLowerCase(Locale.ROOT);
        if (common.contains(lower)) {
            throw new WeakPasswordException("This password is too common. Choose something harder to guess.");
        }
        String name = emailName(email);
        if (name.length() >= MIN_EMAIL_NAME && lower.contains(name)) {
            throw new WeakPasswordException("Password must not contain your email address.");
        }
    }

    private static String emailName(String email) {
        if (email == null) {
            return "";
        }
        int at = email.indexOf('@');
        return (at >= 0 ? email.substring(0, at) : email).trim().toLowerCase(Locale.ROOT);
    }

    private static Set<String> load() {
        try (InputStream in = PasswordPolicy.class.getResourceAsStream(LIST)) {
            if (in == null) {
                throw new IllegalStateException("Missing classpath resource " + LIST);
            }
            Set<String> set = new HashSet<>();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                String line;
                while ((line = r.readLine()) != null) {
                    if (!line.isEmpty()) {
                        set.add(line.toLowerCase(Locale.ROOT));
                    }
                }
            }
            return Set.copyOf(set);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
