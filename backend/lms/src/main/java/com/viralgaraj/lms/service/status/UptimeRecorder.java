package com.viralgaraj.lms.service.status;

import com.viralgaraj.lms.domain.VideoAsset;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.storage.StorageService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * Writes one uptime sample a minute while the app and its database work (every 30 s, so a slow
 * tick doesn't lose a minute). Video storage is checked every 5 minutes by looking up a real
 * video's playlist, the same permission playback uses.
 */
@Slf4j
@Component
public class UptimeRecorder {

    static final Duration STORAGE_CHECK_EVERY = Duration.ofMinutes(5);
    static final Duration KEEP = Duration.ofDays(100);

    private final UptimeStore store;
    private final StorageService storage;
    private final VideoAssetRepository videos;
    private final Clock clock;

    private Instant storageCheckedAt;
    private Boolean storageOk;

    @org.springframework.beans.factory.annotation.Autowired
    public UptimeRecorder(UptimeStore store, StorageService storage, VideoAssetRepository videos) {
        this(store, storage, videos, Clock.systemUTC());
    }

    UptimeRecorder(UptimeStore store, StorageService storage, VideoAssetRepository videos, Clock clock) {
        this.store = store;
        this.storage = storage;
        this.videos = videos;
        this.clock = clock;
    }

    @Scheduled(fixedDelay = 30_000, initialDelay = 10_000)
    public void tick() {
        try {
            Instant now = clock.instant();
            store.record(now.truncatedTo(ChronoUnit.MINUTES), storageOk(now));
        } catch (RuntimeException ex) {
            // No sample = a down minute, which is what happened. The next tick tries again.
            log.warn("Could not record an uptime sample: {}", ex.getMessage());
        }
    }

    @Scheduled(cron = "0 20 3 * * *")
    public void prune() {
        try {
            int n = store.prune(clock.instant().minus(KEEP));
            log.info("Removed {} old uptime samples", n);
        } catch (RuntimeException ex) {
            log.warn("Could not remove old uptime samples: {}", ex.getMessage());
        }
    }

    /** The last storage check, redone every 5 minutes; null when storage or videos aren't set up. */
    synchronized Boolean storageOk(Instant now) {
        if (storageCheckedAt != null && now.isBefore(storageCheckedAt.plus(STORAGE_CHECK_EVERY))) {
            return storageOk;
        }
        storageCheckedAt = now;
        if (!storage.isEnabled()) {
            storageOk = null;
            return null;
        }
        try {
            storageOk = videos.findFirstByStatusAndHlsManifestKeyIsNotNull(VideoAssetStatus.READY)
                    .map(VideoAsset::getHlsManifestKey)
                    .map(storage::exists)
                    .orElse(null);
        } catch (RuntimeException ex) {
            log.warn("Video storage check failed: {}", ex.getMessage());
            storageOk = false;
        }
        return storageOk;
    }
}
