package com.viralgaraj.lms.controller;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Proves a request comes from the frontend server (not a browser): it must carry the
 * shared {@code INTERNAL_API_KEY} in the {@code X-Internal-Key} header. With no key
 * configured, internal-only endpoints are switched off.
 */
@Component
class InternalCallGuard {

    static final String HEADER = "X-Internal-Key";

    private final byte[] key;

    InternalCallGuard(@Value("${app.internal-api-key:}") String key) {
        this.key = key == null ? new byte[0] : key.trim().getBytes(StandardCharsets.UTF_8);
    }

    void assertInternal(HttpServletRequest request) {
        if (key.length == 0) {
            throw new AccessDeniedException("Single sign-on isn't configured on this server (INTERNAL_API_KEY is not set).");
        }
        String sent = request.getHeader(HEADER);
        if (sent == null || !MessageDigest.isEqual(key, sent.trim().getBytes(StandardCharsets.UTF_8))) {
            throw new AccessDeniedException("Not allowed");
        }
    }
}
