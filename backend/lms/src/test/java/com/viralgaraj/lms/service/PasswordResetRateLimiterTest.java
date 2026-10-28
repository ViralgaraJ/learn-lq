package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.TooManyRequestsException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PasswordResetRateLimiterTest {

    private static final class MutableClock extends Clock {
        Instant now = Instant.parse("2026-10-28T08:00:00Z");

        @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Test
    void aClientOverItsBudgetIsRefusedUntilTheWindowPasses() {
        MutableClock clock = new MutableClock();
        PasswordResetRateLimiter limiter = new PasswordResetRateLimiter(2, 3, Duration.ofMinutes(60), clock);

        limiter.checkClient("1.2.3.4");
        limiter.checkClient("1.2.3.4");
        assertThatThrownBy(() -> limiter.checkClient("1.2.3.4")).isInstanceOf(TooManyRequestsException.class);
        assertThatCode(() -> limiter.checkClient("5.6.7.8")).doesNotThrowAnyException();

        clock.now = clock.now.plus(Duration.ofMinutes(61));
        assertThatCode(() -> limiter.checkClient("1.2.3.4")).doesNotThrowAnyException();
    }

    @Test
    void anAddressGetsOnlyAFewResetEmailsAnHourWhateverItsSpelling() {
        MutableClock clock = new MutableClock();
        PasswordResetRateLimiter limiter = new PasswordResetRateLimiter(100, 2, Duration.ofMinutes(60), clock);

        assertThat(limiter.allowEmail("Ann@Example.com")).isTrue();
        assertThat(limiter.allowEmail(" ann@example.com ")).isTrue();
        assertThat(limiter.allowEmail("ann@example.com")).isFalse();
        assertThat(limiter.allowEmail("bob@example.com")).isTrue();

        clock.now = clock.now.plus(Duration.ofMinutes(61));
        assertThat(limiter.allowEmail("ann@example.com")).isTrue();
    }
}
