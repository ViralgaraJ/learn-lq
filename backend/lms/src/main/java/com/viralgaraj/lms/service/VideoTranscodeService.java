package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.VideoAsset;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.storage.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Transcodes an uploaded source video to HLS with ffmpeg and uploads the package
 * to the object store. Runs off the request thread (a single background worker)
 * and flips the asset PROCESSING → READY / FAILED when done.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class VideoTranscodeService {

    private final StorageService storage;
    private final VideoAssetRepository assetRepository;

    private final ExecutorService pool = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "video-transcode");
        t.setDaemon(true);
        return t;
    });

    /** Queue an MP4→HLS transcode; the source temp file is deleted afterwards. */
    public void submit(UUID assetId, Path source) {
        pool.submit(() -> {
            try {
                transcode(assetId, source);
            } finally {
                try {
                    Files.deleteIfExists(source);
                } catch (IOException ignored) {
                    // best effort
                }
            }
        });
    }

    private void transcode(UUID assetId, Path source) {
        Path outDir = null;
        try {
            outDir = Files.createTempDirectory("hls-" + assetId);
            runFfmpeg(source, outDir);
            BigDecimal duration = probeDuration(source);
            String prefix = "hls/" + assetId + "/";
            uploadDir(outDir, prefix);

            assetRepository.findById(assetId).ifPresent(asset -> {
                asset.setHlsManifestKey(prefix + "master.m3u8");
                asset.setDurationSeconds(duration);
                asset.setStatus(VideoAssetStatus.READY);
                assetRepository.save(asset);
            });
            log.info("Transcoded asset {} → READY ({}s)", assetId, duration);
        } catch (Exception e) {
            log.warn("Transcode failed for asset {}: {}", assetId, e.getMessage());
            assetRepository.findById(assetId).ifPresent(asset -> {
                asset.setStatus(VideoAssetStatus.FAILED);
                assetRepository.save(asset);
            });
        } finally {
            if (outDir != null) {
                deleteDir(outDir);
            }
        }
    }

    private void runFfmpeg(Path source, Path outDir) throws IOException, InterruptedException {
        List<String> cmd = List.of("ffmpeg", "-y", "-i", source.toString(),
                "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                // A keyframe every 2s: resuming or seeking mid-lesson starts promptly instead
                // of decoding from a keyframe up to ~10s back (x264's default spacing).
                "-force_key_frames", "expr:gte(t,n_forced*2)", "-sc_threshold", "0",
                "-c:a", "aac",
                "-hls_time", "6", "-hls_playlist_type", "vod",
                "-hls_segment_filename", "seg%d.ts", "master.m3u8");
        Process p = new ProcessBuilder(cmd).directory(outDir.toFile()).redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes());
        int code = p.waitFor();
        if (code != 0) {
            String tail = out.length() > 600 ? out.substring(out.length() - 600) : out;
            throw new IllegalStateException("ffmpeg exit " + code + ": " + tail);
        }
    }

    private BigDecimal probeDuration(Path source) {
        try {
            Process p = new ProcessBuilder("ffprobe", "-v", "error",
                    "-show_entries", "format=duration",
                    "-of", "default=noprint_wrappers=1:nokey=1", source.toString())
                    .redirectErrorStream(true).start();
            String out = new String(p.getInputStream().readAllBytes()).trim();
            p.waitFor();
            String first = out.lines().findFirst().orElse("0").trim();
            return new BigDecimal(first).setScale(2, java.math.RoundingMode.HALF_UP);
        } catch (Exception e) {
            return BigDecimal.ZERO;
        }
    }

    private void uploadDir(Path dir, String prefix) throws IOException {
        try (var files = Files.list(dir)) {
            for (Path f : files.toList()) {
                String name = f.getFileName().toString();
                String ct = name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl"
                        : name.endsWith(".ts") ? "video/mp2t" : "application/octet-stream";
                storage.putFile(prefix + name, f, ct);
            }
        }
    }

    private void deleteDir(Path dir) {
        try (var w = Files.walk(dir)) {
            w.sorted(Comparator.reverseOrder()).map(Path::toFile).forEach(File::delete);
        } catch (IOException ignored) {
            // best effort
        }
    }
}
