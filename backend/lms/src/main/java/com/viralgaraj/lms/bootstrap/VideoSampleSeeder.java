package com.viralgaraj.lms.bootstrap;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.VideoAsset;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.SectionRepository;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.storage.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;

/**
 * Generates one short HLS clip with ffmpeg on first boot and attaches a copy to
 * EVERY lesson, so the whole catalog is playable out of the box (admins can
 * replace any lesson via the upload UI). Best-effort: never fails startup.
 * Runs after {@link DataSeeder}.
 */
@Slf4j
@Component
@Order(2)
@ConditionalOnProperty(name = "app.seed.enabled", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class VideoSampleSeeder implements ApplicationRunner {

    private static final BigDecimal SAMPLE_DURATION = BigDecimal.valueOf(20);

    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final VideoAssetRepository videoAssetRepository;
    private final StorageService storageService;

    @Override
    public void run(ApplicationArguments args) {
        if (!storageService.isEnabled()) {
            log.info("Object storage disabled — skipping sample video seed");
            return;
        }
        if (videoAssetRepository.count() > 0) {
            return;
        }
        List<Course> courses = courseRepository.findAll();
        if (courses.isEmpty()) {
            return;
        }
        Path hls = null;
        try {
            hls = generateSampleHls();
            int seeded = 0;
            for (Course course : courses) {
                for (Section section : sectionRepository.findByCourseOrderByPositionAsc(course)) {
                    VideoAsset asset = videoAssetRepository.save(VideoAsset.builder()
                            .section(section).status(VideoAssetStatus.PROCESSING).build());
                    String prefix = "hls/" + asset.getId() + "/";
                    uploadDir(hls, prefix);
                    asset.setHlsManifestKey(prefix + "master.m3u8");
                    asset.setDurationSeconds(SAMPLE_DURATION);
                    asset.setStatus(VideoAssetStatus.READY);
                    videoAssetRepository.save(asset);
                    seeded++;
                }
            }
            log.info("Seeded sample HLS video for {} lessons", seeded);
        } catch (Exception e) {
            log.warn("Sample video seed failed (continuing without it): {}", e.getMessage());
        } finally {
            if (hls != null) {
                deleteDir(hls);
            }
        }
    }

    /** Render a 20s synthetic clip to HLS once; reused for every lesson. */
    private Path generateSampleHls() throws Exception {
        Path tmp = Files.createTempDirectory("hls-seed-");
        List<String> cmd = List.of("ffmpeg", "-y",
                "-f", "lavfi", "-i", "testsrc=duration=20:size=640x360:rate=15",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=20",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast",
                // Keyframe every 2s, as uploads get (see VideoTranscodeService).
                "-force_key_frames", "expr:gte(t,n_forced*2)", "-sc_threshold", "0",
                "-c:a", "aac", "-shortest",
                "-hls_time", "4", "-hls_playlist_type", "vod",
                "-hls_segment_filename", "seg%d.ts", "master.m3u8");
        Process p = new ProcessBuilder(cmd).directory(tmp.toFile()).redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes());
        int code = p.waitFor();
        if (code != 0) {
            throw new IllegalStateException("ffmpeg exit " + code + ": " + out);
        }
        return tmp;
    }

    private void uploadDir(Path dir, String prefix) throws Exception {
        try (var files = Files.list(dir)) {
            for (Path f : files.toList()) {
                String name = f.getFileName().toString();
                String ct = name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl"
                        : name.endsWith(".ts") ? "video/mp2t" : "application/octet-stream";
                storageService.putFile(prefix + name, f, ct);
            }
        }
    }

    private void deleteDir(Path dir) {
        try (var w = Files.walk(dir)) {
            w.sorted(Comparator.reverseOrder()).map(Path::toFile).forEach(java.io.File::delete);
        } catch (Exception ignored) {
            // best effort
        }
    }
}
