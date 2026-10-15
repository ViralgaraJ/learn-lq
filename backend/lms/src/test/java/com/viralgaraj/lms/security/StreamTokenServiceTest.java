package com.viralgaraj.lms.security;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class StreamTokenServiceTest {

    private static final JwtProperties PROPS =
            new JwtProperties("test-secret-test-secret-test-secret-32b", "lms", 3600, 86400);
    private static final Instant NOW = Instant.parse("2026-10-15T10:00:00Z");

    private final UUID asset = UUID.randomUUID();
    private final UUID alice = UUID.randomUUID();
    private final UUID bob = UUID.randomUUID();

    private static StreamTokenService at(Instant now) {
        return new StreamTokenService(PROPS, Clock.fixed(now, ZoneOffset.UTC));
    }

    @Test
    void tokenWorksForTheUserItWasIssuedTo() {
        String token = at(NOW).issue(asset, alice, Duration.ofMinutes(10));
        assertThat(at(NOW).verify(token, alice)).contains(asset);
    }

    @Test
    void tokenDoesNotWorkForSomeoneElse() {
        String token = at(NOW).issue(asset, alice, Duration.ofMinutes(10));
        assertThat(at(NOW).verify(token, bob)).isEmpty();
        assertThat(at(NOW).verify(token, null)).isEmpty();
    }

    @Test
    void tokenLastsThreeTimesTheVideoButAtLeastAnHour() {
        String longVideo = at(NOW).issue(asset, alice, Duration.ofMinutes(40));
        assertThat(at(NOW.plus(Duration.ofMinutes(119))).verify(longVideo, alice)).contains(asset);
        assertThat(at(NOW.plus(Duration.ofMinutes(121))).verify(longVideo, alice)).isEmpty();

        String shortVideo = at(NOW).issue(asset, alice, Duration.ofMinutes(2));
        assertThat(at(NOW.plus(Duration.ofMinutes(59))).verify(shortVideo, alice)).contains(asset);
        assertThat(at(NOW.plus(Duration.ofMinutes(61))).verify(shortVideo, alice)).isEmpty();
    }

    @Test
    void tamperedOrForeignTokensAreRejected() {
        String token = at(NOW).issue(asset, alice, Duration.ofMinutes(10));
        String forged = at(NOW).issue(UUID.randomUUID(), alice, Duration.ofMinutes(10));
        // Someone else's asset id with this token's signature.
        String swapped = forged.substring(0, forged.indexOf('.')) + token.substring(token.indexOf('.'));
        assertThat(at(NOW).verify(swapped, alice)).isEmpty();

        StreamTokenService otherSecret = new StreamTokenService(
                new JwtProperties("another-secret-another-secret-32bytes!!", "lms", 3600, 86400),
                Clock.fixed(NOW, ZoneOffset.UTC));
        assertThat(otherSecret.verify(token, alice)).isEmpty();

        assertThat(at(NOW).verify(asset.toString(), alice)).isEmpty();
        assertThat(at(NOW).verify("not.a-token", alice)).isEmpty();
        assertThat(at(NOW).verify("", alice)).isEmpty();
    }

    @Test
    void tokenIsSafeInAUrlPath() {
        String token = at(NOW).issue(asset, alice, Duration.ofMinutes(10));
        assertThat(token).matches("[A-Za-z0-9_\\-]+\\.[A-Za-z0-9_\\-]+");
    }
}
