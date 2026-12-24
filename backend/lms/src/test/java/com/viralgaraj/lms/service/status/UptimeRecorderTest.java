package com.viralgaraj.lms.service.status;

import com.viralgaraj.lms.domain.VideoAsset;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.storage.StorageService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UptimeRecorderTest {

    private static final Instant NOW = Instant.parse("2026-12-24T12:00:41Z");

    @Mock UptimeStore store;
    @Mock StorageService storage;
    @Mock VideoAssetRepository videos;

    private UptimeRecorder recorder(Instant now) {
        return new UptimeRecorder(store, storage, videos, Clock.fixed(now, ZoneOffset.UTC));
    }

    @Test
    void recordsTheCurrentMinute() {
        when(storage.isEnabled()).thenReturn(false);

        recorder(NOW).tick();

        verify(store).record(Instant.parse("2026-12-24T12:00:00Z"), null);
    }

    @Test
    void checksStorageWithARealVideoAndOnlyEveryFiveMinutes() {
        UptimeRecorder r = recorder(NOW);
        when(storage.isEnabled()).thenReturn(true);
        when(videos.findFirstByStatusAndHlsManifestKeyIsNotNull(VideoAssetStatus.READY))
                .thenReturn(Optional.of(VideoAsset.builder().hlsManifestKey("hls/a/index.m3u8").build()));
        when(storage.exists("hls/a/index.m3u8")).thenReturn(true);

        assertThat(r.storageOk(NOW)).isTrue();
        assertThat(r.storageOk(NOW.plus(Duration.ofMinutes(4)))).isTrue();
        verify(storage, times(1)).exists(any());
        r.storageOk(NOW.plus(Duration.ofMinutes(5)));
        verify(storage, times(2)).exists(any());
    }

    @Test
    void noReadyVideoMeansStorageIsNotChecked() {
        when(storage.isEnabled()).thenReturn(true);
        when(videos.findFirstByStatusAndHlsManifestKeyIsNotNull(VideoAssetStatus.READY)).thenReturn(Optional.empty());

        assertThat(recorder(NOW).storageOk(NOW)).isNull();
    }

    @Test
    void aStorageErrorCountsAsStorageDown() {
        when(storage.isEnabled()).thenReturn(true);
        when(videos.findFirstByStatusAndHlsManifestKeyIsNotNull(VideoAssetStatus.READY))
                .thenReturn(Optional.of(VideoAsset.builder().hlsManifestKey("k").build()));
        when(storage.exists("k")).thenThrow(new RuntimeException("network"));

        assertThat(recorder(NOW).storageOk(NOW)).isFalse();
    }

    @Test
    void aFailedWriteDoesNotStopTheScheduler() {
        when(storage.isEnabled()).thenReturn(false);
        doThrow(new RuntimeException("db down")).when(store).record(any(), isNull());

        recorder(NOW).tick(); // no exception
    }
}
