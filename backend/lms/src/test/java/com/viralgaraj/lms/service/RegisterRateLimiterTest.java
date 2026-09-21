package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.TooManyRequestsException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RegisterRateLimiterTest {

    private static final class MutableClock extends Clock {
        Instant now = Instant.parse("2026-09-21T08:00:00Z");

        @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Test
    void blocksAfterBudgetIsSpentAndRecoversAfterTheWindow() {
        MutableClock clock = new MutableClock();
        RegisterRateLimiter limiter = new RegisterRateLimiter(3, Duration.ofMinutes(10), clock);

        for (int i = 0; i < 3; i++) {
            limiter.check("1.2.3.4");
        }
        assertThatThrownBy(() -> limiter.check("1.2.3.4")).isInstanceOf(TooManyRequestsException.class);

        clock.now = clock.now.plus(Duration.ofMinutes(11));
        assertThatCode(() -> limiter.check("1.2.3.4")).doesNotThrowAnyException();
    }

    @Test
    void keysAreIndependent() {
        RegisterRateLimiter limiter = new RegisterRateLimiter(1, Duration.ofMinutes(10), new MutableClock());
        limiter.check("a");
        assertThatCode(() -> limiter.check("b")).doesNotThrowAnyException();
        assertThatThrownBy(() -> limiter.check("a")).isInstanceOf(TooManyRequestsException.class);
    }
}
