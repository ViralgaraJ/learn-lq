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
 * Stops password guessing. After {@code maxPerAccount} wrong passwords for one email in
 * the window, that account refuses sign-in (even with the right password) until the
 * oldest failure ages out; one network address gets {@code maxPerClient} failures across
 * all accounts. A successful sign-in clears the account's count.
 *
 * <p>In-memory, per backend instance. Behind several instances each keeps its own
 * count, which still caps guessing at a small multiple of the limit.
 */
@Component
public class LoginThrottle {

    private final ConcurrentHashMap<String, Deque<Instant>> failures = new ConcurrentHashMap<>();
    private final int maxPerAccount;
    private final int maxPerClient;
    private final Duration window;
    private final Clock clock;

    @Autowired
    public LoginThrottle(@Value("${app.login.max-failures-per-account:5}") int maxPerAccount,
                         @Value("${app.login.max-failures-per-client:50}") int maxPerClient,
                         @Value("${app.login.window-minutes:15}") long windowMinutes) {
        this(maxPerAccount, maxPerClient, Duration.ofMinutes(windowMinutes), Clock.systemUTC());
    }

    LoginThrottle(int maxPerAccount, int maxPerClient, Duration window, Clock clock) {
        this.maxPerAccount = maxPerAccount;
        this.maxPerClient = maxPerClient;
        this.window = window;
        this.clock = clock;
    }

    /** Refuses the attempt when the account or the client has failed too often recently. */
    public void check(String email, String client) {
        Instant now = clock.instant();
        blockIfOver(accountKey(email), maxPerAccount, now,
                "Too many failed sign-in attempts for this account. Try again in %d minutes, or reset your password.");
        blockIfOver(clientKey(client), maxPerClient, now,
                "Too many failed sign-in attempts from this network. Try again in %d minutes.");
    }

    public void recordFailure(String email, String client) {
        Instant now = clock.instant();
        add(accountKey(email), now);
        add(clientKey(client), now);
        if (failures.size() > 50_000) {
            failures.entrySet().removeIf(e -> {
                synchronized (e.getValue()) {
                    prune(e.getValue(), now);
                    return e.getValue().isEmpty();
                }
            });
        }
    }

    public void recordSuccess(String email) {
        failures.remove(accountKey(email));
    }

    private void blockIfOver(String key, int max, Instant now, String message) {
        Deque<Instant> q = failures.get(key);
        if (q == null) {
            return;
        }
        synchronized (q) {
            prune(q, now);
            if (q.size() >= max) {
                long seconds = Duration.between(now, q.peekFirst().plus(window)).toSeconds();
                long minutes = Math.max(1, (seconds + 59) / 60);
                throw new TooManyRequestsException(String.format(message, minutes));
            }
        }
    }

    private void add(String key, Instant now) {
        Deque<Instant> q = failures.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (q) {
            prune(q, now);
            q.addLast(now);
        }
    }

    private void prune(Deque<Instant> q, Instant now) {
        while (!q.isEmpty() && !q.peekFirst().isAfter(now.minus(window))) {
            q.pollFirst();
        }
    }

    private static String accountKey(String email) {
        return "a:" + (email == null ? "" : email.trim().toLowerCase(Locale.ROOT));
    }

    private static String clientKey(String client) {
        return "c:" + (client == null ? "" : client);
    }
}
