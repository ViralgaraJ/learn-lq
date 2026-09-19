package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.DeviceLimitExceededException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.AuthToken;
import com.viralgaraj.lms.domain.DeviceRemovalRequest;
import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuthTokenPurpose;
import com.viralgaraj.lms.domain.enums.DeviceRemovalStatus;
import com.viralgaraj.lms.dto.DeviceDtos.DeviceRemovalRequestView;
import com.viralgaraj.lms.dto.DeviceDtos.DeviceView;
import com.viralgaraj.lms.repository.AuthTokenRepository;
import com.viralgaraj.lms.repository.DeviceRemovalRequestRepository;
import com.viralgaraj.lms.repository.RefreshTokenRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.TokenHasher;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * Enforces the per-user device (concurrent session) limit, and the
 * self-service "let me swap a device" request/approval flow for when a user
 * hits it. A "device" is one active (non-revoked, unexpired) refresh token —
 * refresh rotates the row in place, so a continuous session never grows the
 * count; only a genuinely new login does.
 */
@Service
@RequiredArgsConstructor
public class DeviceService {

    private final RefreshTokenRepository refreshTokenRepository;
    private final DeviceRemovalRequestRepository requestRepository;
    private final AuthTokenRepository authTokenRepository;
    private final UserRepository userRepository;
    private final PlatformSettingsService platformSettingsService;

    @Value("${app.device.request-ttl-seconds:900}")
    private long requestTtlSeconds;

    @Transactional(readOnly = true)
    public List<DeviceView> activeDevices(User user) {
        return refreshTokenRepository.findByUserAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtAsc(user, Instant.now())
                .stream().map(DeviceService::toView).toList();
    }

    /**
     * Called right before a login issues tokens. Throws (and stages a request
     * token) if the user is already at their limit. Runs in its own
     * transaction — the caller's transaction is about to be rolled back
     * (that's the whole point of the exception), but the staged AuthToken
     * must survive that rollback so the follow-up "pick a device" call can
     * find it.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW, noRollbackFor = DeviceLimitExceededException.class)
    public void assertUnderDeviceLimit(User user) {
        int max = platformSettingsService.maxDevicesPerUser();
        int active = refreshTokenRepository.countByUserAndRevokedAtIsNullAndExpiresAtAfter(user, Instant.now());
        if (active < max) {
            return;
        }
        List<DeviceView> devices = activeDevices(user);
        String raw = TokenHasher.randomToken();
        authTokenRepository.save(AuthToken.builder()
                .user(user)
                .purpose(AuthTokenPurpose.DEVICE_REQUEST)
                .tokenHash(TokenHasher.hash(raw))
                .expiresAt(Instant.now().plusSeconds(requestTtlSeconds))
                .build());
        throw new DeviceLimitExceededException(raw, devices);
    }

    /** The device list for a pending device-limit token (used by the "pick a device to sign out" form). */
    @Transactional(readOnly = true)
    public List<DeviceView> deviceContext(String rawToken) {
        return activeDevices(requireUsableToken(rawToken).getUser());
    }

    @Transactional
    public void createRemovalRequest(String rawToken, UUID deviceId, String note) {
        AuthToken token = requireUsableToken(rawToken);
        RefreshToken device = refreshTokenRepository.findById(deviceId)
                .filter(rt -> rt.getUser().getId().equals(token.getUser().getId()) && rt.isActive())
                .orElseThrow(() -> new BadRequestException("That device is no longer signed in."));
        if (requestRepository.existsByUserAndRefreshTokenAndStatus(token.getUser(), device, DeviceRemovalStatus.PENDING)) {
            throw new ConflictException("A removal request for this device is already pending.");
        }
        token.setUsedAt(Instant.now());
        requestRepository.save(DeviceRemovalRequest.builder()
                .user(token.getUser())
                .refreshToken(device)
                .note(note)
                .build());
    }

    @Transactional(readOnly = true)
    public List<DeviceRemovalRequestView> pendingRequests() {
        return requestRepository.findByStatusOrderByCreatedAtAsc(DeviceRemovalStatus.PENDING)
                .stream().map(DeviceService::toRequestView).toList();
    }

    @Transactional
    public void approve(UUID requestId) {
        DeviceRemovalRequest req = requirePending(requestId);
        req.getRefreshToken().setRevokedAt(Instant.now());
        req.setStatus(DeviceRemovalStatus.APPROVED);
        req.setResolvedAt(Instant.now());
    }

    @Transactional
    public void reject(UUID requestId) {
        DeviceRemovalRequest req = requirePending(requestId);
        req.setStatus(DeviceRemovalStatus.REJECTED);
        req.setResolvedAt(Instant.now());
    }

    /** Admin: a specific user's currently signed-in devices. */
    @Transactional(readOnly = true)
    public List<DeviceView> devicesForUser(UUID userId) {
        User user = userRepository.findById(userId).orElseThrow(() -> ResourceNotFoundException.of("User", userId));
        return activeDevices(user);
    }

    /** Admin: sign a specific device out immediately, no approval flow. */
    @Transactional
    public void adminRevoke(UUID userId, UUID deviceId) {
        RefreshToken token = refreshTokenRepository.findById(deviceId)
                .filter(rt -> rt.getUser().getId().equals(userId))
                .orElseThrow(() -> ResourceNotFoundException.of("Device", deviceId));
        token.setRevokedAt(Instant.now());
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private AuthToken requireUsableToken(String rawToken) {
        AuthToken token = authTokenRepository.findByTokenHash(TokenHasher.hash(rawToken))
                .orElseThrow(() -> new BadRequestException("This request has expired. Please try signing in again."));
        if (token.getPurpose() != AuthTokenPurpose.DEVICE_REQUEST || !token.isUsable()) {
            throw new BadRequestException("This request has expired. Please try signing in again.");
        }
        return token;
    }

    private DeviceRemovalRequest requirePending(UUID requestId) {
        DeviceRemovalRequest req = requestRepository.findById(requestId)
                .orElseThrow(() -> ResourceNotFoundException.of("Device removal request", requestId));
        if (req.getStatus() != DeviceRemovalStatus.PENDING) {
            throw new ConflictException("This request has already been resolved.");
        }
        return req;
    }

    private static DeviceView toView(RefreshToken t) {
        return new DeviceView(t.getId().toString(), describe(t.getUserAgent()), t.getIp(), t.getCreatedAt());
    }

    private static DeviceRemovalRequestView toRequestView(DeviceRemovalRequest r) {
        User user = r.getUser();
        return new DeviceRemovalRequestView(
                r.getId().toString(),
                user.getId().toString(),
                user.getEmail(),
                user.getFullName(),
                user.getCompany() != null ? user.getCompany().getName() : null,
                toView(r.getRefreshToken()),
                r.getStatus().name(),
                r.getNote(),
                r.getCreatedAt());
    }

    private static final List<String> BROWSER_NEEDLES = List.of("Edg/", "OPR/", "Chrome/", "Firefox/", "Safari/");
    private static final List<String> BROWSER_LABELS = List.of("Edge", "Opera", "Chrome", "Firefox", "Safari");

    /** A small heuristic UA parser — good enough for a human-readable device label, not exhaustive. */
    private static String describe(String userAgent) {
        if (userAgent == null || userAgent.isBlank()) {
            return "Unknown device";
        }
        String browser = null;
        for (int i = 0; i < BROWSER_NEEDLES.size(); i++) {
            if (userAgent.contains(BROWSER_NEEDLES.get(i))) {
                browser = BROWSER_LABELS.get(i);
                break;
            }
        }
        String os = Arrays.asList("iPhone", "iPad").stream().anyMatch(userAgent::contains) ? "iOS"
                : userAgent.contains("Android") ? "Android"
                : userAgent.contains("Windows") ? "Windows"
                : userAgent.contains("Mac OS") ? "macOS"
                : userAgent.contains("Linux") ? "Linux"
                : null;
        if (browser == null && os == null) {
            return "Unknown device";
        }
        if (browser == null) {
            return os;
        }
        if (os == null) {
            return browser;
        }
        return browser + " on " + os;
    }
}
