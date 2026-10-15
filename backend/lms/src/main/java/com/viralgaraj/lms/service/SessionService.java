package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.SessionLimitException;
import com.viralgaraj.lms.domain.SessionEvent;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.UserSession;
import com.viralgaraj.lms.domain.enums.SessionEventType;
import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.dto.SessionDtos.SessionEventResponse;
import com.viralgaraj.lms.dto.SessionDtos.SessionResponse;
import com.viralgaraj.lms.repository.RefreshTokenRepository;
import com.viralgaraj.lms.repository.SessionEventRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.UserSessionRepository;
import com.viralgaraj.lms.service.SessionPolicyService.SessionPolicy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Device sessions: starts them under the device policy, answers "is this
 * session still live?" for every request (cached briefly), and revokes them.
 *
 * <p>The liveness cache is per instance. With several backend instances,
 * replace {@link #cache} with a shared store (e.g. Redis); nothing else changes.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SessionService {

    /** How long a liveness answer is reused before re-reading the database. */
    static final Duration CACHE_TTL = Duration.ofSeconds(20);
    /** last_seen_at is written at most this often per session. */
    static final Duration TOUCH_INTERVAL = Duration.ofMinutes(1);
    /** Ended sessions, old tokens and audit rows are kept this long. */
    static final Duration RETENTION = Duration.ofDays(90);

    private final UserSessionRepository sessionRepository;
    private final SessionEventRepository eventRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final UserRepository userRepository;
    private final SessionPolicyService policyService;

    private final Map<UUID, CachedState> cache = new ConcurrentHashMap<>();
    private final Map<UUID, Instant> lastTouch = new ConcurrentHashMap<>();

    /** Where a sign-in came from. {@code deviceId} is the browser's stable random id, if it sent one. */
    public record ClientInfo(String deviceId, String userAgent, String ip) {
        public static final ClientInfo UNKNOWN = new ClientInfo(null, null, null);
    }

    private record CachedState(SessionRevokeReason revokedReason, Instant checkedAt) {
    }

    // ── Start ────────────────────────────────────────────────────────────────

    /** {@link #start(User, ClientInfo, Collection, boolean)} without asking first: the oldest go unseen. */
    @Transactional(noRollbackFor = SessionLimitException.class)
    public UserSession start(User user, ClientInfo client, Collection<UUID> evictIds) {
        return start(user, client, evictIds, false);
    }

    /**
     * Opens a session for a sign-in that already passed its credential checks. A session
     * from the same browser is replaced rather than counted. Then the device limit applies:
     * <ul>
     *   <li>BLOCK_NEW: refused with {@link SessionLimitException#blocked}. Nothing the user
     *       sends here frees a slot ({@code evictIds} is ignored): only signing out on one of
     *       those devices, or an admin / HR, can.</li>
     *   <li>SIGN_OUT_OLDEST: the sessions in {@code evictIds} (confirmed on the sign-in page)
     *       are signed out. If that isn't enough and {@code askFirst}, it answers with
     *       {@link SessionLimitException#confirmSignOut} so the page can show which devices
     *       will go; otherwise the least recently used are signed out.</li>
     * </ul>
     */
    @Transactional(noRollbackFor = SessionLimitException.class)
    public UserSession start(User user, ClientInfo client, Collection<UUID> evictIds, boolean askFirst) {
        // Serialise sign-ins per user so two at once can't both fit under the limit.
        userRepository.findByIdForUpdate(user.getId());
        Instant now = Instant.now();
        SessionPolicy policy = policyService.effective(user);
        String label = DeviceLabels.from(client.userAgent());
        Set<UUID> evict = evictIds == null ? Set.of() : Set.copyOf(evictIds);

        List<UserSession> active = sessionRepository.findActiveByUserId(user.getId(), now);
        List<UserSession> sameDevice = client.deviceId() == null ? List.of()
                : active.stream().filter(s -> client.deviceId().equals(s.getDeviceId())).toList();
        List<UserSession> otherDevices = active.stream().filter(s -> !sameDevice.contains(s)).toList(); // oldest first
        boolean blockNew = policy.limited() && policy.mode() == SessionLimitMode.BLOCK_NEW;

        if (blockNew && otherDevices.size() >= policy.maxDevices()) {
            record(user.getId(), null, SessionEventType.LOGIN_BLOCKED, null, client.ip(), label,
                    "Device limit of " + policy.maxDevices() + " reached");
            throw SessionLimitException.blocked(policy.maxDevices(),
                    otherDevices.stream().map(s -> toResponse(s, null)).toList());
        }

        List<UserSession> chosen = blockNew ? List.of()
                : otherDevices.stream().filter(s -> evict.contains(s.getId())).toList();
        List<UserSession> others = otherDevices.stream().filter(s -> !chosen.contains(s)).toList();
        int excess = policy.limited() ? others.size() - policy.maxDevices() + 1 : 0;
        if (excess > 0 && askFirst) {
            // Show which devices would go before any does; nothing is signed out yet.
            throw SessionLimitException.confirmSignOut(policy.maxDevices(),
                    otherDevices.stream().map(s -> toResponse(s, null)).toList(),
                    otherDevices.size() - policy.maxDevices() + 1);
        }

        sameDevice.forEach(s -> revoke(s, SessionRevokeReason.REPLACED, null));
        chosen.forEach(s -> revoke(s, SessionRevokeReason.SIGNED_OUT_ELSEWHERE, user.getId()));
        for (int i = 0; i < excess; i++) {
            revoke(others.get(i), SessionRevokeReason.LIMIT_EVICTED, null);
        }

        UserSession session = sessionRepository.save(UserSession.builder()
                .user(user)
                .deviceId(truncate(client.deviceId(), 64))
                .deviceLabel(label)
                .userAgent(truncate(client.userAgent(), 400))
                .ip(truncate(client.ip(), 64))
                .createdAt(now)
                .lastSeenAt(now)
                .expiresAt(now.plus(Duration.ofHours(policy.lifetimeHours())))
                .build());
        record(user.getId(), session.getId(), SessionEventType.LOGIN, null, session.getIp(), label, null);
        return session;
    }

    /** The BLOCK_NEW check of {@link #start} on its own, for sign-in gates that open no session yet. */
    @Transactional(noRollbackFor = SessionLimitException.class)
    public void assertCanStart(User user, ClientInfo client) {
        SessionPolicy policy = policyService.effective(user);
        if (!policy.limited() || policy.mode() != SessionLimitMode.BLOCK_NEW) {
            return;
        }
        List<UserSession> others = sessionRepository.findActiveByUserId(user.getId(), Instant.now()).stream()
                .filter(s -> client.deviceId() == null || !client.deviceId().equals(s.getDeviceId()))
                .toList();
        if (others.size() >= policy.maxDevices()) {
            record(user.getId(), null, SessionEventType.LOGIN_BLOCKED, null, client.ip(),
                    DeviceLabels.from(client.userAgent()), "Device limit of " + policy.maxDevices() + " reached");
            throw SessionLimitException.blocked(policy.maxDevices(), others.stream().map(s -> toResponse(s, null)).toList());
        }
    }

    // ── Liveness (called on every authenticated request) ─────────────────────

    /** Null when the session is live; otherwise why it ended. */
    public SessionRevokeReason revokedReason(UUID sessionId) {
        Instant now = Instant.now();
        CachedState cached = cache.get(sessionId);
        if (cached != null && cached.checkedAt().plus(CACHE_TTL).isAfter(now)) {
            return cached.revokedReason();
        }
        UserSession s = sessionRepository.findById(sessionId).orElse(null);
        SessionRevokeReason reason = s == null ? SessionRevokeReason.EXPIRED
                : s.getRevokedAt() != null ? s.getRevokedReason()
                : s.getExpiresAt().isAfter(now) ? null
                : SessionRevokeReason.EXPIRED;
        cache.put(sessionId, new CachedState(reason, now));
        return reason;
    }

    /** Records activity; throttled in memory so it writes at most once a minute per session. */
    @Transactional
    public void touch(UUID sessionId) {
        Instant now = Instant.now();
        Instant previous = lastTouch.get(sessionId);
        if (previous != null && previous.plus(TOUCH_INTERVAL).isAfter(now)) {
            return;
        }
        lastTouch.put(sessionId, now);
        sessionRepository.touch(sessionId, now, now.minus(TOUCH_INTERVAL));
    }

    // ── Revoke ───────────────────────────────────────────────────────────────

    @Transactional
    public void revoke(UserSession session, SessionRevokeReason reason, UUID actorId) {
        if (session.getRevokedAt() != null) {
            return;
        }
        session.setRevokedAt(Instant.now());
        session.setRevokedReason(reason);
        session.setRevokedBy(actorId);
        refreshTokenRepository.revokeAllForSession(session.getId(), session.getRevokedAt());
        record(session.getUser().getId(), session.getId(),
                reason == SessionRevokeReason.LOGOUT ? SessionEventType.LOGOUT
                        : reason == SessionRevokeReason.REUSE_DETECTED ? SessionEventType.REUSE_DETECTED
                        : SessionEventType.REVOKED,
                actorId, session.getIp(), session.getDeviceLabel(), reason.name());
        forgetAfterCommit(session.getId());
    }

    /** Ends every live session of a user (optionally keeping one), and any pre-session refresh tokens. */
    @Transactional
    public int revokeAllForUser(User user, SessionRevokeReason reason, UUID actorId, UUID keepSessionId) {
        List<UserSession> active = sessionRepository.findActiveByUserId(user.getId(), Instant.now());
        int n = 0;
        for (UserSession s : active) {
            if (!s.getId().equals(keepSessionId)) {
                revoke(s, reason, actorId);
                n++;
            }
        }
        if (keepSessionId == null) {
            refreshTokenRepository.revokeAllForUser(user, Instant.now());
        }
        return n;
    }

    @Transactional
    public void revokeAllForUsers(Collection<User> users, SessionRevokeReason reason, UUID actorId) {
        users.forEach(u -> revokeAllForUser(u, reason, actorId, null));
    }

    // ── Read ─────────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<UserSession> active(UUID userId) {
        return sessionRepository.findActiveByUserId(userId, Instant.now());
    }

    @Transactional(readOnly = true)
    public List<SessionResponse> list(UUID userId, UUID currentSessionId) {
        List<SessionResponse> out = new ArrayList<>(active(userId).stream()
                .map(s -> toResponse(s, currentSessionId)).toList());
        // Most recently used first, the requesting device on top.
        out.sort((a, b) -> a.current() != b.current() ? (a.current() ? -1 : 1)
                : b.lastSeenAt().compareTo(a.lastSeenAt()));
        return out;
    }

    @Transactional(readOnly = true)
    public List<SessionEventResponse> events(UUID userId) {
        List<SessionEvent> events = eventRepository.findTop50ByUserIdOrderByCreatedAtDesc(userId);
        Map<UUID, String> actors = userRepository.findAllById(events.stream()
                        .map(SessionEvent::getActorId).filter(Objects::nonNull).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(User::getId, User::getFullName, (a, b) -> a));
        return events.stream().map(e -> new SessionEventResponse(e.getType().name(), e.getDetail(),
                e.getDeviceLabel(), e.getIp(), e.getActorId() == null ? null : actors.get(e.getActorId()),
                e.getCreatedAt())).toList();
    }

    public static SessionResponse toResponse(UserSession s, UUID currentSessionId) {
        return new SessionResponse(s.getId().toString(), s.getDeviceLabel(), s.getIp(), s.getCreatedAt(),
                s.getLastSeenAt(), s.getExpiresAt(), s.getId().equals(currentSessionId));
    }

    // ── Housekeeping ─────────────────────────────────────────────────────────

    /** Daily: drop long-ended sessions, tokens and audit rows. */
    @Scheduled(cron = "0 30 3 * * *")
    @Transactional
    public void purgeOld() {
        Instant cutoff = Instant.now().minus(RETENTION);
        int tokens = refreshTokenRepository.deleteEndedBefore(cutoff);
        int sessions = sessionRepository.deleteEndedBefore(cutoff);
        int events = eventRepository.deleteOlderThan(cutoff);
        Instant stale = Instant.now().minus(CACHE_TTL.multipliedBy(3));
        cache.values().removeIf(c -> c.checkedAt().isBefore(stale));
        lastTouch.values().removeIf(t -> t.isBefore(Instant.now().minus(TOUCH_INTERVAL.multipliedBy(2))));
        log.info("Session cleanup: tokens={} sessions={} events={}", tokens, sessions, events);
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    void record(UUID userId, UUID sessionId, SessionEventType type, UUID actorId, String ip, String label, String detail) {
        eventRepository.save(SessionEvent.builder()
                .userId(userId).sessionId(sessionId).type(type).actorId(actorId)
                .ip(truncate(ip, 64)).deviceLabel(label).detail(truncate(detail, 300))
                .build());
    }

    /** Drop the cached answer once the revocation is committed, so the next request re-reads it. */
    private void forgetAfterCommit(UUID sessionId) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    cache.remove(sessionId);
                }
            });
        } else {
            cache.remove(sessionId);
        }
    }

    private static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
