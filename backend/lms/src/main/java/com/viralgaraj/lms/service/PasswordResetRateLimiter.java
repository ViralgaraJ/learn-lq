package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.TooManyRequestsException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Sliding-window limits for the public "Forgot password" endpoint, so it can't be used
 * to flood someone's inbox or use up the platform's sending quota (which would stop
 * every other email too). Two budgets:
 * <ul>
 *   <li>per client address: over it, the request is refused (429);</li>
 *   <li>per email address: over it, the request still succeeds but no email is sent,
 *       so the response never reveals whether the account exists.</li>
 * </ul>
 * In-memory (per instance), like {@link RegisterRateLimiter}.
 */
@Component
public class PasswordResetRateLimiter {

    private final Window perClient;
    private final Window perEmail;

    @Autowired
    public PasswordResetRateLimiter(@Value("${app.password-reset.max-per-client:10}") int maxPerClient,
                                    @Value("${app.password-reset.max-per-email:3}") int maxPerEmail,
                                    @Value("${app.password-reset.window-minutes:60}") long windowMinutes) {
        this(maxPerClient, maxPerEmail, Duration.ofMinutes(windowMinutes), Clock.systemUTC());
    }

    PasswordResetRateLimiter(int maxPerClient, int maxPerEmail, Duration window, Clock clock) {
        this.perClient = new Window(maxPerClient, window, clock);
        this.perEmail = new Window(maxPerEmail, window, clock);
    }

    /** Record a request from {@code client}; throws once that address is over its budget. */
    public void checkClient(String client) {
        if (!perClient.tryAcquire(client)) {
            throw new TooManyRequestsException("Too many password reset requests. Please try again later.");
        }
    }

    /** Record a reset email to {@code email}; false once that address has had its share for now. */
    public boolean allowEmail(String email) {
        return perEmail.tryAcquire(email.trim().toLowerCase(Locale.ROOT));
    }

    private static final class Window {
        private final ConcurrentHashMap<String, Deque<Instant>> hits = new ConcurrentHashMap<>();
        private final int max;
        private final Duration length;
        private final Clock clock;

        Window(int max, Duration length, Clock clock) {
            this.max = max;
            this.length = length;
            this.clock = clock;
        }

        boolean tryAcquire(String key) {
            Instant now = clock.instant();
            Deque<Instant> q = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
            boolean allowed;
            synchronized (q) {
                while (!q.isEmpty() && q.peekFirst().isBefore(now.minus(length))) {
                    q.pollFirst();
                }
                allowed = q.size() < max;
                if (allowed) {
                    q.addLast(now);
                }
            }
            if (hits.size() > 10_000) {
                hits.entrySet().removeIf(e -> e.getValue().isEmpty());
            }
            return allowed;
        }
    }
}
