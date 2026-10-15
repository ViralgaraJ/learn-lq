package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.SessionLimitException;
import com.viralgaraj.lms.domain.SessionEvent;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.UserSession;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.SessionEventType;
import com.viralgaraj.lms.domain.enums.SessionLimitMode;
import com.viralgaraj.lms.domain.enums.SessionRevokeReason;
import com.viralgaraj.lms.repository.RefreshTokenRepository;
import com.viralgaraj.lms.repository.SessionEventRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.UserSessionRepository;
import com.viralgaraj.lms.service.SessionPolicyService.SessionPolicy;
import com.viralgaraj.lms.service.SessionService.ClientInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionServiceTest {

    @Mock UserSessionRepository sessionRepository;
    @Mock SessionEventRepository eventRepository;
    @Mock RefreshTokenRepository refreshTokenRepository;
    @Mock UserRepository userRepository;
    @Mock SessionPolicyService policyService;
    @InjectMocks SessionService service;

    private final User user = Fixtures.user(Fixtures.company("Acme"), Role.EMPLOYEE, "Al Ice");
    private final ClientInfo laptop = new ClientInfo("laptop", "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0", "1.1.1.1");

    @BeforeEach
    void setup() {
        lenient().when(sessionRepository.save(any(UserSession.class))).thenAnswer(inv -> {
            UserSession s = inv.getArgument(0);
            if (s.getId() == null) {
                s.setId(UUID.randomUUID());
            }
            return s;
        });
    }

    private void policy(int max, SessionLimitMode mode) {
        when(policyService.effective(user)).thenReturn(new SessionPolicy(max, mode, 720, "platform"));
    }

    /** Active sessions, oldest (least recently used) first, as the repository returns them. */
    private List<UserSession> active(String... deviceIds) {
        List<UserSession> out = new ArrayList<>();
        Instant t = Instant.now().minusSeconds(3600);
        for (String d : deviceIds) {
            t = t.plusSeconds(60);
            out.add(UserSession.builder().id(UUID.randomUUID()).user(user).deviceId(d).deviceLabel(d)
                    .createdAt(t).lastSeenAt(t).expiresAt(Instant.now().plusSeconds(3600)).build());
        }
        when(sessionRepository.findActiveByUserId(eq(user.getId()), any())).thenReturn(out);
        return out;
    }

    @Test
    void unlimitedPolicyJustOpensASession() {
        policy(0, SessionLimitMode.SIGN_OUT_OLDEST);
        List<UserSession> existing = active("phone", "tablet", "desktop");

        UserSession s = service.start(user, laptop, null);

        assertThat(s.getDeviceLabel()).isEqualTo("Chrome on Windows");
        assertThat(s.getExpiresAt()).isAfter(Instant.now().plusSeconds(719 * 3600));
        existing.forEach(e -> assertThat(e.getRevokedAt()).isNull());
        verify(userRepository).findByIdForUpdate(user.getId());
    }

    @Test
    void signOutOldestEndsTheLeastRecentlyUsedDevice() {
        policy(1, SessionLimitMode.SIGN_OUT_OLDEST);
        List<UserSession> existing = active("phone");

        service.start(user, laptop, null);

        assertThat(existing.get(0).getRevokedReason()).isEqualTo(SessionRevokeReason.LIMIT_EVICTED);
        verify(refreshTokenRepository).revokeAllForSession(eq(existing.get(0).getId()), any());
    }

    @Test
    void loweringTheLimitEvictsEveryExcessDeviceOldestFirst() {
        policy(2, SessionLimitMode.SIGN_OUT_OLDEST);
        List<UserSession> existing = active("a", "b", "c");

        service.start(user, laptop, null);

        assertThat(existing.get(0).getRevokedAt()).isNotNull();
        assertThat(existing.get(1).getRevokedAt()).isNotNull();
        assertThat(existing.get(2).getRevokedAt()).isNull();
    }

    @Test
    void signingInAgainOnTheSameBrowserReplacesItsSessionInsteadOfCountingIt() {
        policy(1, SessionLimitMode.BLOCK_NEW);
        List<UserSession> existing = active("laptop");

        service.start(user, laptop, null);

        assertThat(existing.get(0).getRevokedReason()).isEqualTo(SessionRevokeReason.REPLACED);
    }

    @Test
    void blockNewRefusesTheSignInAndListsTheDevices() {
        policy(1, SessionLimitMode.BLOCK_NEW);
        List<UserSession> existing = active("phone");

        assertThatThrownBy(() -> service.start(user, laptop, null))
                .isInstanceOf(SessionLimitException.class)
                .satisfies(e -> assertThat(((SessionLimitException) e).getDevices())
                        .extracting(d -> d.id()).containsExactly(existing.get(0).getId().toString()));

        assertThat(existing.get(0).getRevokedAt()).isNull();
        verify(sessionRepository, never()).save(any());
        ArgumentCaptor<SessionEvent> event = ArgumentCaptor.forClass(SessionEvent.class);
        verify(eventRepository).save(event.capture());
        assertThat(event.getValue().getType()).isEqualTo(SessionEventType.LOGIN_BLOCKED);
    }

    @Test
    void blockNewCannotBeGotAroundBySigningADeviceOutFromTheSignInPage() {
        policy(1, SessionLimitMode.BLOCK_NEW);
        List<UserSession> existing = active("phone");

        assertThatThrownBy(() -> service.start(user, laptop, List.of(existing.get(0).getId()), true))
                .isInstanceOf(SessionLimitException.class)
                .satisfies(e -> {
                    SessionLimitException ex = (SessionLimitException) e;
                    assertThat(ex.getMode()).isEqualTo(SessionLimitMode.BLOCK_NEW);
                    assertThat(ex.getSignOutCount()).isZero();
                    assertThat(ex.getMessage()).contains("ask your administrator");
                });
        assertThat(existing.get(0).getRevokedAt()).isNull();
        verify(sessionRepository, never()).save(any());
    }

    @Test
    void signOutOldestAsksFirstShowingTheDevicesWithTheOldestSuggested() {
        policy(2, SessionLimitMode.SIGN_OUT_OLDEST);
        List<UserSession> existing = active("a", "b", "c");

        assertThatThrownBy(() -> service.start(user, laptop, null, true))
                .isInstanceOf(SessionLimitException.class)
                .satisfies(e -> {
                    SessionLimitException ex = (SessionLimitException) e;
                    assertThat(ex.getMode()).isEqualTo(SessionLimitMode.SIGN_OUT_OLDEST);
                    assertThat(ex.getDevices()).hasSize(3);
                    assertThat(ex.getSignOutCount()).isEqualTo(2);
                    assertThat(ex.getSuggestedSessionIds()).containsExactly(
                            existing.get(0).getId().toString(), existing.get(1).getId().toString());
                });
        // Nothing is signed out until the user confirms, and no LOGIN_BLOCKED is recorded.
        existing.forEach(e -> assertThat(e.getRevokedAt()).isNull());
        verify(sessionRepository, never()).save(any());
        verify(eventRepository, never()).save(any());
    }

    @Test
    void signOutOldestSignsOutTheDeviceTheUserConfirmed() {
        policy(2, SessionLimitMode.SIGN_OUT_OLDEST);
        List<UserSession> existing = active("a", "b");

        // They kept the oldest and chose the newer one instead.
        service.start(user, laptop, List.of(existing.get(1).getId()), true);

        assertThat(existing.get(0).getRevokedAt()).isNull();
        assertThat(existing.get(1).getRevokedReason()).isEqualTo(SessionRevokeReason.SIGNED_OUT_ELSEWHERE);
        verify(sessionRepository).save(any(UserSession.class));
    }

    @Test
    void signOutOldestAsksAgainWhenTooFewDevicesWereChosen() {
        policy(1, SessionLimitMode.SIGN_OUT_OLDEST);
        List<UserSession> existing = active("a", "b");

        assertThatThrownBy(() -> service.start(user, laptop, List.of(existing.get(0).getId()), true))
                .isInstanceOf(SessionLimitException.class)
                .satisfies(e -> assertThat(((SessionLimitException) e).getSignOutCount()).isEqualTo(2));
        existing.forEach(e -> assertThat(e.getRevokedAt()).isNull());
    }

    @Test
    void evictIdsThatAreNotTheUsersOwnDevicesAreIgnored() {
        policy(1, SessionLimitMode.SIGN_OUT_OLDEST);
        active("phone");

        assertThatThrownBy(() -> service.start(user, laptop, List.of(UUID.randomUUID()), true))
                .isInstanceOf(SessionLimitException.class);
    }

    @Test
    void assertCanStartOnlyThrowsUnderBlockNew() {
        policy(1, SessionLimitMode.SIGN_OUT_OLDEST);
        service.assertCanStart(user, laptop); // no throw, no lookup needed
        verify(sessionRepository, never()).findActiveByUserId(any(), any());

        policy(1, SessionLimitMode.BLOCK_NEW);
        active("phone");
        assertThatThrownBy(() -> service.assertCanStart(user, laptop)).isInstanceOf(SessionLimitException.class);
    }

    @Test
    void livenessIsCachedBrieflyAndReportsWhyASessionEnded() {
        UUID live = UUID.randomUUID();
        UUID evicted = UUID.randomUUID();
        UUID gone = UUID.randomUUID();
        when(sessionRepository.findById(live)).thenReturn(Optional.of(UserSession.builder().id(live).user(user)
                .expiresAt(Instant.now().plusSeconds(60)).build()));
        when(sessionRepository.findById(evicted)).thenReturn(Optional.of(UserSession.builder().id(evicted).user(user)
                .expiresAt(Instant.now().plusSeconds(60)).revokedAt(Instant.now())
                .revokedReason(SessionRevokeReason.LIMIT_EVICTED).build()));
        when(sessionRepository.findById(gone)).thenReturn(Optional.empty());

        assertThat(service.revokedReason(live)).isNull();
        assertThat(service.revokedReason(live)).isNull();
        assertThat(service.revokedReason(evicted)).isEqualTo(SessionRevokeReason.LIMIT_EVICTED);
        assertThat(service.revokedReason(gone)).isEqualTo(SessionRevokeReason.EXPIRED);
        verify(sessionRepository, times(1)).findById(live);
    }

    @Test
    void revokingDropsTheCachedAnswerSoTheNextRequestSeesIt() {
        UserSession s = UserSession.builder().id(UUID.randomUUID()).user(user)
                .expiresAt(Instant.now().plusSeconds(3600)).build();
        when(sessionRepository.findById(s.getId())).thenReturn(Optional.of(s));
        assertThat(service.revokedReason(s.getId())).isNull();

        service.revoke(s, SessionRevokeReason.ADMIN, UUID.randomUUID());

        assertThat(service.revokedReason(s.getId())).isEqualTo(SessionRevokeReason.ADMIN);
    }

    @Test
    void touchWritesAtMostOncePerInterval() {
        UUID sid = UUID.randomUUID();
        service.touch(sid);
        service.touch(sid);
        verify(sessionRepository, times(1)).touch(eq(sid), any(), any());
    }

    @Test
    void revokeAllCanKeepTheCurrentDevice() {
        List<UserSession> existing = active("phone", "laptop");

        int n = service.revokeAllForUser(user, SessionRevokeReason.SIGNED_OUT_ELSEWHERE, user.getId(),
                existing.get(1).getId());

        assertThat(n).isEqualTo(1);
        assertThat(existing.get(0).getRevokedAt()).isNotNull();
        assertThat(existing.get(1).getRevokedAt()).isNull();
        verify(refreshTokenRepository, never()).revokeAllForUser(any(), any());
    }

    @Test
    void revokeAllWithoutKeepAlsoEndsPreSessionTokens() {
        active("phone");
        service.revokeAllForUser(user, SessionRevokeReason.PASSWORD_CHANGED, user.getId(), null);
        verify(refreshTokenRepository).revokeAllForUser(eq(user), any());
        verify(eventRepository, atLeastOnce()).save(any());
    }

    @Test
    void deviceLabelsAreReadable() {
        assertThat(DeviceLabels.from("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Version/17.0 Mobile Safari/604.1"))
                .isEqualTo("Safari on iPhone");
        assertThat(DeviceLabels.from("Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36 Edg/120"))
                .isEqualTo("Edge on Windows");
        assertThat(DeviceLabels.from("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Gecko Firefox/121.0"))
                .isEqualTo("Firefox on macOS");
        assertThat(DeviceLabels.from("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36"))
                .isEqualTo("Chrome on Android");
        assertThat(DeviceLabels.from(null)).isEqualTo("Unknown device");
        assertThat(Set.of(DeviceLabels.from("curl/8"))).containsExactly("Unknown device");
    }
}
