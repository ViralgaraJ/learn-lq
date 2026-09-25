package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.TooManyRequestsException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LoginThrottleTest {

    /** A clock the test moves by hand. */
    private static final class MovableClock extends Clock {
        Instant now = Instant.parse("2026-09-25T10:00:00Z");

        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private final MovableClock clock = new MovableClock();
    private final LoginThrottle throttle = new LoginThrottle(5, 50, Duration.ofMinutes(15), clock);

    private void fail(String email, String client, int times) {
        for (int i = 0; i < times; i++) {
            throttle.check(email, client);
            throttle.recordFailure(email, client);
        }
    }

    @Test
    void anAccountIsPausedAfterFiveWrongPasswords() {
        fail("mike@acme.com", "1.2.3.4", 5);
        assertThatThrownBy(() -> throttle.check("mike@acme.com", "9.9.9.9"))
                .isInstanceOf(TooManyRequestsException.class)
                .hasMessageContaining("Try again in 15 minutes");
        // Case and spaces don't give an attacker a fresh count.
        assertThatThrownBy(() -> throttle.check(" MIKE@acme.com ", "1.2.3.4")).isInstanceOf(TooManyRequestsException.class);
        // Other accounts are unaffected.
        assertThatCode(() -> throttle.check("sarah@acme.com", "5.5.5.5")).doesNotThrowAnyException();
    }

    @Test
    void thePauseEndsOnceTheFailuresAgeOut() {
        fail("mike@acme.com", "1.2.3.4", 5);
        clock.now = clock.now.plus(Duration.ofMinutes(15)).plusSeconds(1);
        assertThatCode(() -> throttle.check("mike@acme.com", "1.2.3.4")).doesNotThrowAnyException();
    }

    @Test
    void aSuccessfulSignInResetsTheAccountCount() {
        fail("mike@acme.com", "1.2.3.4", 4);
        throttle.recordSuccess("mike@acme.com");
        fail("mike@acme.com", "1.2.3.4", 4);
        assertThatCode(() -> throttle.check("mike@acme.com", "1.2.3.4")).doesNotThrowAnyException();
    }

    @Test
    void oneNetworkAddressCannotGuessAcrossManyAccounts() {
        for (int i = 0; i < 50; i++) {
            fail("user" + i + "@acme.com", "6.6.6.6", 1);
        }
        assertThatThrownBy(() -> throttle.check("someone-else@acme.com", "6.6.6.6"))
                .isInstanceOf(TooManyRequestsException.class)
                .hasMessageContaining("from this network");
    }
}
