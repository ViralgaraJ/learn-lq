package com.viralgaraj.lms.security.mfa;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Optional;

/**
 * Encrypts authenticator secrets at rest (AES-256-GCM), so a database backup on its own
 * can't produce codes. The key is {@code MFA_ENCRYPTION_KEY}: base64 of 32 random bytes.
 * Without a usable key {@link #enabled()} is false and MfaService decides what that means.
 */
@Slf4j
@Component
public class MfaCrypto {

    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final SecretKey key;

    public MfaCrypto(@Value("${app.mfa.encryption-key:}") String keyB64) {
        this.key = parse(keyB64);
    }

    private static SecretKey parse(String keyB64) {
        if (keyB64 == null || keyB64.isBlank()) {
            return null;
        }
        try {
            byte[] raw = Base64.getDecoder().decode(keyB64.trim());
            if (raw.length != 32) {
                log.error("MFA_ENCRYPTION_KEY must be base64 of 32 bytes (got {} bytes); two-factor sign-in is unavailable", raw.length);
                return null;
            }
            return new SecretKeySpec(raw, "AES");
        } catch (IllegalArgumentException e) {
            log.error("MFA_ENCRYPTION_KEY is not valid base64; two-factor sign-in is unavailable");
            return null;
        }
    }

    public boolean enabled() {
        return key != null;
    }

    public String encrypt(String plain) {
        if (key == null) {
            throw new IllegalStateException("MFA encryption key is not configured");
        }
        try {
            byte[] iv = new byte[IV_BYTES];
            RANDOM.nextBytes(iv);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(ByteBuffer.allocate(iv.length + ct.length).put(iv).put(ct).array());
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    public Optional<String> decrypt(String enc) {
        if (key == null || enc == null) {
            return Optional.empty();
        }
        try {
            byte[] all = Base64.getDecoder().decode(enc);
            if (all.length <= IV_BYTES) {
                return Optional.empty();
            }
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, all, 0, IV_BYTES));
            byte[] pt = c.doFinal(all, IV_BYTES, all.length - IV_BYTES);
            return Optional.of(new String(pt, StandardCharsets.UTF_8));
        } catch (IllegalArgumentException | java.security.GeneralSecurityException e) {
            return Optional.empty();
        }
    }
}
