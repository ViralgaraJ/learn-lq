package com.viralgaraj.lms.controller;

import com.viralgaraj.lms.dto.VideoDtos.AssetStatus;
import com.viralgaraj.lms.dto.VideoDtos.PlaybackGrant;
import com.viralgaraj.lms.dto.VideoDtos.ProgressHeartbeat;
import com.viralgaraj.lms.dto.VideoDtos.ProgressState;
import com.viralgaraj.lms.dto.VideoDtos.ReviewGrant;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.security.StreamTokenService;
import com.viralgaraj.lms.service.VideoService;
import com.viralgaraj.lms.storage.StorageService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import software.amazon.awssdk.core.ResponseInputStream;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

@RestController
@RequestMapping("/videos")
@RequiredArgsConstructor
public class VideoController {

    private final VideoService videoService;
    private final StorageService storageService;
    private final VideoAssetRepository videoAssetRepository;
    private final StreamTokenService streamTokenService;

    /** Authorize playback (drip + sequence gating) and return the manifest URL. */
    @GetMapping("/{sectionId}/playback")
    public PlaybackGrant playback(@PathVariable int sectionId,
                                  @RequestParam String courseSlug,
                                  @AuthenticationPrincipal AuthPrincipal principal) {
        return videoService.playback(principal.userId(), courseSlug, sectionId);
    }

    /** Start watching a finished lesson again; uses up one rewatch when the admin has set a limit. */
    @PostMapping("/{sectionId}/rewatch")
    public PlaybackGrant rewatch(@PathVariable int sectionId,
                                 @RequestParam String courseSlug,
                                 @AuthenticationPrincipal AuthPrincipal principal) {
        return videoService.startRewatch(principal.userId(), courseSlug, sectionId);
    }

    /** Admin/HR: watch a lesson video for review. No gating, never counts as training; admins may fast-forward. */
    @GetMapping("/{sectionId}/review")
    @PreAuthorize("hasAnyRole('ADMIN','HR')")
    public ReviewGrant review(@PathVariable int sectionId,
                              @RequestParam String courseSlug,
                              @AuthenticationPrincipal AuthPrincipal principal) {
        return videoService.review(principal.role(), principal.companyId(), principal.userId(), courseSlug, sectionId);
    }

    /** HR: start watching a reviewed lesson again; uses up one HR rewatch when the admin has set a limit. */
    @PostMapping("/{sectionId}/review/rewatch")
    @PreAuthorize("hasRole('HR')")
    public ReviewGrant reviewRewatch(@PathVariable int sectionId,
                                     @RequestParam String courseSlug,
                                     @AuthenticationPrincipal AuthPrincipal principal) {
        return videoService.startReviewRewatch(principal.userId(), principal.companyId(), courseSlug, sectionId);
    }

    /** HR review heartbeat: how far they've watched, so a finished review can be closed when rewatching is off. */
    @PostMapping("/{sectionId}/review/progress")
    @PreAuthorize("hasRole('HR')")
    public ProgressState reviewProgress(@PathVariable int sectionId,
                                        @RequestParam String courseSlug,
                                        @RequestBody ProgressHeartbeat beat,
                                        @AuthenticationPrincipal AuthPrincipal principal) {
        return videoService.reviewHeartbeat(principal.userId(), principal.companyId(), courseSlug, sectionId, beat);
    }

    /** Heartbeat — server stores the monotonic furthest and derives completion. */
    @PostMapping("/{sectionId}/progress")
    public ProgressState progress(@PathVariable int sectionId,
                                  @RequestParam String courseSlug,
                                  @RequestBody ProgressHeartbeat beat,
                                  @AuthenticationPrincipal AuthPrincipal principal) {
        return videoService.heartbeat(principal.userId(), courseSlug, sectionId, beat);
    }

    /** Admin: upload a source MP4 for a lesson; it transcodes to HLS in the background. */
    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasRole('ADMIN')")
    public AssetStatus upload(@RequestParam String courseSlug,
                              @RequestParam int sectionId,
                              @RequestParam("file") MultipartFile file) {
        return videoService.upload(courseSlug, sectionId, file);
    }

    /** Current video-asset status for a lesson (drives the admin upload UI). */
    @GetMapping("/{sectionId}/asset")
    @PreAuthorize("hasAnyRole('ADMIN','HR')")
    public AssetStatus assetStatus(@PathVariable int sectionId, @RequestParam String courseSlug) {
        return videoService.assetStatus(courseSlug, sectionId);
    }

    /**
     * Authenticated streaming proxy for HLS manifests + segments. The delivery
     * bucket is private; bytes only leave through here, with Range support so the
     * player can seek within already-watched content. The token is handed out by the
     * gated /playback and /review endpoints and only works for the user it was issued to,
     * until it expires, so a copied stream URL is no use to anyone else.
     */
    @GetMapping("/stream/{token}/**")
    public void stream(@PathVariable String token,
                       HttpServletRequest request,
                       HttpServletResponse response,
                       @AuthenticationPrincipal AuthPrincipal principal) throws IOException {
        // Thrown, not sendError: an error dispatch runs without the caller's identity and would answer 401.
        UUID assetId = streamTokenService.verify(token, principal != null ? principal.userId() : null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "This video link isn't valid for you"));
        String prefix = "/videos/stream/" + token + "/";
        String uri = request.getRequestURI();
        int at = uri.indexOf(prefix);
        String rel = at >= 0 ? URLDecoder.decode(uri.substring(at + prefix.length()), StandardCharsets.UTF_8) : "";
        if (rel.isBlank() || rel.contains("..")) {
            response.sendError(HttpServletResponse.SC_BAD_REQUEST);
            return;
        }
        if (!videoAssetRepository.existsById(assetId)) {
            response.sendError(HttpServletResponse.SC_NOT_FOUND);
            return;
        }

        String key = "hls/" + assetId + "/" + rel;
        String range = request.getHeader("Range");
        try (ResponseInputStream<GetObjectResponse> in = storageService.get(key, range)) {
            GetObjectResponse meta = in.response();
            response.setHeader("Accept-Ranges", "bytes");
            response.setContentType(contentTypeFor(rel, meta.contentType()));
            if (meta.contentRange() != null) {
                response.setStatus(HttpServletResponse.SC_PARTIAL_CONTENT);
                response.setHeader("Content-Range", meta.contentRange());
            }
            if (meta.contentLength() != null) {
                response.setContentLengthLong(meta.contentLength());
            }
            in.transferTo(response.getOutputStream());
        } catch (NoSuchKeyException e) {
            response.sendError(HttpServletResponse.SC_NOT_FOUND);
        }
    }

    private static String contentTypeFor(String path, String fallback) {
        String p = path.toLowerCase();
        if (p.endsWith(".m3u8")) {
            return "application/vnd.apple.mpegurl";
        }
        if (p.endsWith(".ts")) {
            return "video/mp2t";
        }
        if (p.endsWith(".m4s") || p.endsWith(".mp4")) {
            return "video/mp4";
        }
        if (p.endsWith(".key") || p.endsWith(".bin")) {
            return "application/octet-stream";
        }
        return fallback != null ? fallback : "application/octet-stream";
    }
}
