package com.viralgaraj.lms.security;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

/**
 * Signs the path segment of a video stream URL so it only works for the user it was
 * issued to, and only for a while. It replaces the bare asset id in
 * {@code /videos/stream/{token}/...}: the HLS playlists use relative paths, so every
 * segment request carries the same token without the player doing anything.
 */
@Service
public class StreamTokenService {

    /** Shortest a grant lasts, so a short video can still be paused for a while. */
    static final Duration MIN_TTL = Duration.ofHours(1);
    /** A grant lasts this many times the video's length (pauses, rewinds), at least {@link #MIN_TTL}. */
    static final int TTL_FACTOR = 3;

    private static final Base64.Encoder ENC = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DEC = Base64.getUrlDecoder();

    private final SecretKeySpec key;
    private final Clock clock;

    @Autowired
    public StreamTokenService(JwtProperties properties) {
        this(properties, Clock.systemUTC());
    }

    StreamTokenService(JwtProperties properties, Clock clock) {
        // Own key derived from the JWT secret, so a stream token is never a valid JWT signature.
        this.key = new SecretKeySpec(hmac(("stream:" + properties.secret()).getBytes(StandardCharsets.UTF_8),
                "lms-video-stream".getBytes(StandardCharsets.UTF_8)), "HmacSHA256");
        this.clock = clock;
    }

    /** How long a token for a video of this length lasts: a few times its length, at least {@link #MIN_TTL}. */
    public static Duration lifetime(Duration videoLength) {
        Duration ttl = videoLength != null ? videoLength.multipliedBy(TTL_FACTOR) : MIN_TTL;
        return ttl.compareTo(MIN_TTL) < 0 ? MIN_TTL : ttl;
    }

    /** A token for {@code userId} to stream {@code assetId}, valid for {@link #lifetime}. */
    public String issue(UUID assetId, UUID userId, Duration videoLength) {
        long exp = clock.instant().plus(lifetime(videoLength)).getEpochSecond();
        String payload = ENC.encodeToString((assetId + ":" + userId + ":" + exp).getBytes(StandardCharsets.UTF_8));
        return payload + "." + ENC.encodeToString(sign(payload));
    }

    /** The asset the token grants {@code userId}, if it is genuine, unexpired and theirs. */
    public Optional<UUID> verify(String token, UUID userId) {
        if (token == null || userId == null) {
            return Optional.empty();
        }
        int dot = token.indexOf('.');
        if (dot <= 0) {
            return Optional.empty();
        }
        String payload = token.substring(0, dot);
        try {
            if (!MessageDigest.isEqual(sign(payload), DEC.decode(token.substring(dot + 1)))) {
                return Optional.empty();
            }
            String[] parts = new String(DEC.decode(payload), StandardCharsets.UTF_8).split(":");
            if (parts.length != 3
                    || !UUID.fromString(parts[1]).equals(userId)
                    || Long.parseLong(parts[2]) < clock.instant().getEpochSecond()) {
                return Optional.empty();
            }
            return Optional.of(UUID.fromString(parts[0]));
        } catch (IllegalArgumentException ex) {
            return Optional.empty();
        }
    }

    private byte[] sign(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private static byte[] hmac(byte[] keyBytes, byte[] data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(keyBytes, "HmacSHA256"));
            return mac.doFinal(data);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
