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
import java.util.concurrent.ConcurrentHashMap;

/**
 * Sliding-window limiter for the public "Request Access" endpoint, so it can't be
 * used to flood a company's approvers with requests. In-memory (per instance) —
 * enough to blunt casual abuse; put a real gateway limit in front for more.
 */
@Component
public class RegisterRateLimiter {

    private final ConcurrentHashMap<String, Deque<Instant>> hits = new ConcurrentHashMap<>();
    private final int maxRequests;
    private final Duration window;
    private final Clock clock;

    @Autowired
    public RegisterRateLimiter(@Value("${app.register.max-requests:20}") int maxRequests,
                               @Value("${app.register.window-minutes:10}") long windowMinutes) {
        this(maxRequests, Duration.ofMinutes(windowMinutes), Clock.systemUTC());
    }

    RegisterRateLimiter(int maxRequests, Duration window, Clock clock) {
        this.maxRequests = maxRequests;
        this.window = window;
        this.clock = clock;
    }

    /** Record an attempt for {@code key}; throws once the key exceeds its budget. */
    public void check(String key) {
        Instant now = clock.instant();
        Deque<Instant> q = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (q) {
            while (!q.isEmpty() && q.peekFirst().isBefore(now.minus(window))) {
                q.pollFirst();
            }
            if (q.size() >= maxRequests) {
                throw new TooManyRequestsException("Too many access requests. Please try again in a few minutes.");
            }
            q.addLast(now);
        }
        if (hits.size() > 10_000) {
            hits.entrySet().removeIf(e -> e.getValue().isEmpty());
        }
    }
}
