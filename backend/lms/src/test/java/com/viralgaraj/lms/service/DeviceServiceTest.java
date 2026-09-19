package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.DeviceLimitExceededException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.AuthToken;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.DeviceRemovalRequest;
import com.viralgaraj.lms.domain.RefreshToken;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.AuthTokenPurpose;
import com.viralgaraj.lms.domain.enums.DeviceRemovalStatus;
import com.viralgaraj.lms.dto.DeviceDtos.DeviceView;
import com.viralgaraj.lms.repository.AuthTokenRepository;
import com.viralgaraj.lms.repository.DeviceRemovalRequestRepository;
import com.viralgaraj.lms.repository.RefreshTokenRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.security.TokenHasher;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DeviceServiceTest {

    @Mock RefreshTokenRepository refreshTokenRepository;
    @Mock DeviceRemovalRequestRepository requestRepository;
    @Mock AuthTokenRepository authTokenRepository;
    @Mock UserRepository userRepository;
    @Mock PlatformSettingsService platformSettingsService;
    @InjectMocks DeviceService service;

    private final Company acme = Fixtures.company("Acme");
    private final User user = Fixtures.employee(acme, "Alice");

    private RefreshToken device(String userAgent) {
        return RefreshToken.builder().id(UUID.randomUUID()).user(user)
                .userAgent(userAgent).ip("1.2.3.4").createdAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(3600)).build();
    }

    @Test
    void underLimitDoesNothing() {
        when(platformSettingsService.maxDevicesPerUser()).thenReturn(3);
        when(refreshTokenRepository.countByUserAndRevokedAtIsNullAndExpiresAtAfter(any(), any())).thenReturn(2);
        service.assertUnderDeviceLimit(user); // should not throw
        verify(authTokenRepository, never()).save(any());
    }

    @Test
    void atLimitThrowsAndStagesADeviceRequestToken() {
        when(platformSettingsService.maxDevicesPerUser()).thenReturn(2);
        when(refreshTokenRepository.countByUserAndRevokedAtIsNullAndExpiresAtAfter(any(), any())).thenReturn(2);
        RefreshToken d1 = device("Mozilla/5.0 Chrome/120 Safari/537");
        RefreshToken d2 = device("Mozilla/5.0 (iPhone) Safari/604");
        when(refreshTokenRepository.findByUserAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtAsc(any(), any()))
                .thenReturn(List.of(d1, d2));

        assertThatThrownBy(() -> service.assertUnderDeviceLimit(user))
                .isInstanceOf(DeviceLimitExceededException.class)
                .satisfies(ex -> {
                    DeviceLimitExceededException dle = (DeviceLimitExceededException) ex;
                    assertThat(dle.requestToken()).isNotBlank();
                    assertThat(dle.devices()).hasSize(2);
                    assertThat(dle.devices()).extracting(DeviceView::label)
                            .containsExactly("Chrome", "Safari on iOS");
                });

        ArgumentCaptor<AuthToken> captor = ArgumentCaptor.forClass(AuthToken.class);
        verify(authTokenRepository).save(captor.capture());
        assertThat(captor.getValue().getPurpose()).isEqualTo(AuthTokenPurpose.DEVICE_REQUEST);
        assertThat(captor.getValue().getUser()).isEqualTo(user);
    }

    @Test
    void deviceLabelParsesKnownBrowserOsCombos() {
        when(platformSettingsService.maxDevicesPerUser()).thenReturn(1);
        when(refreshTokenRepository.countByUserAndRevokedAtIsNullAndExpiresAtAfter(any(), any())).thenReturn(1);
        when(refreshTokenRepository.findByUserAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtAsc(any(), any()))
                .thenReturn(List.of(device("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36")));

        assertThatThrownBy(() -> service.assertUnderDeviceLimit(user))
                .asInstanceOf(org.assertj.core.api.InstanceOfAssertFactories.type(DeviceLimitExceededException.class))
                .extracting(ex -> ex.devices().get(0).label())
                .isEqualTo("Chrome on Windows");
    }

    @Test
    void unknownUserAgentYieldsGenericLabel() {
        when(platformSettingsService.maxDevicesPerUser()).thenReturn(1);
        when(refreshTokenRepository.countByUserAndRevokedAtIsNullAndExpiresAtAfter(any(), any())).thenReturn(1);
        when(refreshTokenRepository.findByUserAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtAsc(any(), any()))
                .thenReturn(List.of(device(null)));

        assertThatThrownBy(() -> service.assertUnderDeviceLimit(user))
                .asInstanceOf(org.assertj.core.api.InstanceOfAssertFactories.type(DeviceLimitExceededException.class))
                .extracting(ex -> ex.devices().get(0).label())
                .isEqualTo("Unknown device");
    }

    @Test
    void createRemovalRequestRejectsExpiredOrWrongPurposeToken() {
        String raw = TokenHasher.randomToken();
        AuthToken wrongPurpose = AuthToken.builder().user(user).purpose(AuthTokenPurpose.PASSWORD_RESET)
                .tokenHash(TokenHasher.hash(raw)).expiresAt(Instant.now().plusSeconds(60)).build();
        when(authTokenRepository.findByTokenHash(TokenHasher.hash(raw))).thenReturn(Optional.of(wrongPurpose));

        assertThatThrownBy(() -> service.createRemovalRequest(raw, UUID.randomUUID(), null))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void createRemovalRequestRejectsDeviceBelongingToAnotherUser() {
        String raw = TokenHasher.randomToken();
        AuthToken token = AuthToken.builder().user(user).purpose(AuthTokenPurpose.DEVICE_REQUEST)
                .tokenHash(TokenHasher.hash(raw)).expiresAt(Instant.now().plusSeconds(60)).build();
        when(authTokenRepository.findByTokenHash(TokenHasher.hash(raw))).thenReturn(Optional.of(token));

        User someoneElse = Fixtures.employee(acme, "Bob");
        RefreshToken othersDevice = RefreshToken.builder().id(UUID.randomUUID()).user(someoneElse)
                .expiresAt(Instant.now().plusSeconds(3600)).createdAt(Instant.now()).build();
        UUID deviceId = othersDevice.getId();
        when(refreshTokenRepository.findById(deviceId)).thenReturn(Optional.of(othersDevice));

        assertThatThrownBy(() -> service.createRemovalRequest(raw, deviceId, null))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void createRemovalRequestRejectsDuplicatePendingRequest() {
        String raw = TokenHasher.randomToken();
        AuthToken token = AuthToken.builder().user(user).purpose(AuthTokenPurpose.DEVICE_REQUEST)
                .tokenHash(TokenHasher.hash(raw)).expiresAt(Instant.now().plusSeconds(60)).build();
        when(authTokenRepository.findByTokenHash(TokenHasher.hash(raw))).thenReturn(Optional.of(token));
        RefreshToken myDevice = device("UA");
        when(refreshTokenRepository.findById(myDevice.getId())).thenReturn(Optional.of(myDevice));
        when(requestRepository.existsByUserAndRefreshTokenAndStatus(user, myDevice, DeviceRemovalStatus.PENDING))
                .thenReturn(true);

        assertThatThrownBy(() -> service.createRemovalRequest(raw, myDevice.getId(), null))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void createRemovalRequestSucceedsAndConsumesToken() {
        String raw = TokenHasher.randomToken();
        AuthToken token = AuthToken.builder().user(user).purpose(AuthTokenPurpose.DEVICE_REQUEST)
                .tokenHash(TokenHasher.hash(raw)).expiresAt(Instant.now().plusSeconds(60)).build();
        when(authTokenRepository.findByTokenHash(TokenHasher.hash(raw))).thenReturn(Optional.of(token));
        RefreshToken myDevice = device("UA");
        when(refreshTokenRepository.findById(myDevice.getId())).thenReturn(Optional.of(myDevice));
        lenient().when(requestRepository.existsByUserAndRefreshTokenAndStatus(any(), any(), any())).thenReturn(false);

        service.createRemovalRequest(raw, myDevice.getId(), "please, urgent");

        assertThat(token.getUsedAt()).isNotNull();
        verify(requestRepository).save(any(DeviceRemovalRequest.class));
    }

    @Test
    void approveRevokesTheDeviceAndMarksApproved() {
        RefreshToken targetDevice = device("UA");
        DeviceRemovalRequest req = DeviceRemovalRequest.builder().id(UUID.randomUUID()).user(user)
                .refreshToken(targetDevice).status(DeviceRemovalStatus.PENDING).createdAt(Instant.now()).build();
        when(requestRepository.findById(req.getId())).thenReturn(Optional.of(req));

        service.approve(req.getId());

        assertThat(targetDevice.getRevokedAt()).isNotNull();
        assertThat(req.getStatus()).isEqualTo(DeviceRemovalStatus.APPROVED);
        assertThat(req.getResolvedAt()).isNotNull();
    }

    @Test
    void rejectMarksRejectedWithoutTouchingTheDevice() {
        RefreshToken targetDevice = device("UA");
        DeviceRemovalRequest req = DeviceRemovalRequest.builder().id(UUID.randomUUID()).user(user)
                .refreshToken(targetDevice).status(DeviceRemovalStatus.PENDING).createdAt(Instant.now()).build();
        when(requestRepository.findById(req.getId())).thenReturn(Optional.of(req));

        service.reject(req.getId());

        assertThat(targetDevice.getRevokedAt()).isNull();
        assertThat(req.getStatus()).isEqualTo(DeviceRemovalStatus.REJECTED);
    }

    @Test
    void resolvingAnAlreadyResolvedRequestConflicts() {
        DeviceRemovalRequest req = DeviceRemovalRequest.builder().id(UUID.randomUUID()).user(user)
                .refreshToken(device("UA")).status(DeviceRemovalStatus.APPROVED).createdAt(Instant.now()).build();
        when(requestRepository.findById(req.getId())).thenReturn(Optional.of(req));

        assertThatThrownBy(() -> service.approve(req.getId())).isInstanceOf(ConflictException.class);
    }

    @Test
    void adminRevokeRejectsDeviceBelongingToAnotherUser() {
        User someoneElse = Fixtures.employee(acme, "Bob");
        RefreshToken othersDevice = RefreshToken.builder().id(UUID.randomUUID()).user(someoneElse)
                .expiresAt(Instant.now().plusSeconds(3600)).createdAt(Instant.now()).build();
        when(refreshTokenRepository.findById(othersDevice.getId())).thenReturn(Optional.of(othersDevice));

        assertThatThrownBy(() -> service.adminRevoke(user.getId(), othersDevice.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void adminRevokeSucceedsForOwnDevice() {
        RefreshToken myDevice = device("UA");
        when(refreshTokenRepository.findById(myDevice.getId())).thenReturn(Optional.of(myDevice));

        service.adminRevoke(user.getId(), myDevice.getId());

        assertThat(myDevice.getRevokedAt()).isNotNull();
    }
}
