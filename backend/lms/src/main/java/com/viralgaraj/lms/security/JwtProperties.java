package com.viralgaraj.lms.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Binds the {@code app.jwt.*} configuration. */
@ConfigurationProperties(prefix = "app.jwt")
public record JwtProperties(
        String secret,
        String issuer,
        long accessTokenTtlSeconds,
        long refreshTokenTtlSeconds
) {
}
