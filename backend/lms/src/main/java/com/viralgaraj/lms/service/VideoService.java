package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.QuizAttempt;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoAsset;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.domain.enums.ContentStatus;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.dto.VideoDtos.AssetStatus;
import com.viralgaraj.lms.dto.VideoDtos.PlaybackGrant;
import com.viralgaraj.lms.dto.VideoDtos.ProgressHeartbeat;
import com.viralgaraj.lms.dto.VideoDtos.ProgressState;
import com.viralgaraj.lms.dto.VideoDtos.ReviewGrant;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.SectionRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Secure-video authorization + server-authoritative progress. Drip/sequence
 * gating mirrors the employee CoursePage; completion is derived from the
 * monotonic furthest-watched anchor so a client can't fake it by seeking.
 */
@Service
@RequiredArgsConstructor
public class VideoService {

    /** Seconds the first heartbeat of a lesson may credit (about one player heartbeat interval). */
    private static final double FIRST_BEAT_ALLOWANCE_SEC = 10;


    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final UserRepository userRepository;
    private final VideoAssetRepository videoAssetRepository;
    private final VideoProgressRepository videoProgressRepository;
    private final EmployeeScheduleRepository scheduleRepository;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final VideoTranscodeService transcodeService;
    private final CompanyCatalogService companyCatalogService;

    private final PlatformSettingsService platformSettingsService;

    @Transactional(readOnly = true)
    public PlaybackGrant playback(UUID userId, String courseSlug, int sectionPosition) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));
        User user = userRepository.findById(userId).orElseThrow(() -> notFound("User"));

        assertUnlocked(user, course, section);

        VideoAsset asset = videoAssetRepository.findBySection(section)
                .filter(VideoAsset::isReady)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No video uploaded for this lesson"));

        VideoProgress vp = videoProgressRepository.findByUserAndSection(user, section).orElse(null);
        BigDecimal furthest = vp != null ? vp.getFurthestPositionSeconds() : BigDecimal.ZERO;
        boolean completed = vp != null && vp.isCompleted();
        // Resume point: the last reported position, but never beyond what was actually watched.
        BigDecimal last = vp != null && vp.getLastPositionSeconds() != null ? vp.getLastPositionSeconds() : BigDecimal.ZERO;
        BigDecimal resumeAt = last.max(BigDecimal.ZERO).min(furthest);
        return new PlaybackGrant(manifestUrl(asset), asset.getDurationSeconds(), furthest, completed, resumeAt);
    }

    /**
     * Admin/HR review of a lesson video. No drip or sequence gating and no progress is
     * recorded, so reviewing never counts as anyone's training. Admins may skip ahead;
     * HR watches without fast-forward, and only lessons in their company's curriculum.
     */
    @Transactional(readOnly = true)
    public ReviewGrant review(Role role, UUID companyId, String courseSlug, int sectionPosition) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));

        boolean admin = role == Role.ADMIN;
        if (!admin && (companyId == null || companyCatalogService.effectiveIndex(course, section, companyId) < 0)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This lesson isn't part of your company's curriculum");
        }

        VideoAsset asset = videoAssetRepository.findBySection(section)
                .filter(VideoAsset::isReady)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No video uploaded for this lesson"));
        return new ReviewGrant(manifestUrl(asset), asset.getDurationSeconds(), admin);
    }

    private static String manifestUrl(VideoAsset asset) {
        return "/videos/stream/" + asset.getId() + "/master.m3u8";
    }

    /** Drip-window unlocked AND the previous lesson (in this company's curriculum order) already completed. */
    private void assertUnlocked(User user, Course course, Section section) {
        UUID companyId = user.getCompany() != null ? user.getCompany().getId() : null;
        int idx = companyCatalogService.effectiveIndex(course, section, companyId);
        if (idx < 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This lesson isn't part of your curriculum");
        }

        LocalDate today = LocalDate.now();
        // Same anchor as ProgressCalculationService.programStartDate: the HR-set start, else the join date.
        LocalDate programStart = scheduleRepository.findById(user.getId())
                .map(EmployeeSchedule::getProgramStartDate)
                .orElse(user.getJoinedAt());
        LocalDate effStart = DripCalculator.effectiveStart(programStart, course.getPhase());

        SectionStatus st = DripCalculator.status(effStart, idx,
                course.getVideosPerRelease(), course.getReleaseIntervalDays(), false, today);
        if (st == SectionStatus.LOCKED) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This lesson has not unlocked yet");
        }
        Section prev = companyCatalogService.previousEffective(course, section, companyId);
        if (prev != null && !isLessonFinished(user, prev)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Finish the previous lesson first");
        }
    }

    /** A lesson is finished when its video is completed AND its quiz (if any) is passed. */
    private boolean isLessonFinished(User user, Section section) {
        boolean videoDone = videoProgressRepository.findByUserAndSection(user, section)
                .map(VideoProgress::isCompleted).orElse(false);
        if (!videoDone) {
            return false;
        }
        Quiz quiz = quizRepository.findBySection(section).orElse(null);
        if (quiz == null) {
            return true;
        }
        return quizAttemptRepository.findByUserAndQuizOrderByAttemptNumberAsc(user, quiz).stream()
                .anyMatch(QuizAttempt::isPassed);
    }

    @Transactional
    public ProgressState heartbeat(UUID userId, String courseSlug, int sectionPosition, ProgressHeartbeat beat) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));
        User user = userRepository.findById(userId).orElseThrow(() -> notFound("User"));
        VideoAsset asset = videoAssetRepository.findBySection(section).orElseThrow(() -> notFound("Video"));
        // Same gate as playback: no watch time for a lesson that isn't open yet.
        assertUnlocked(user, course, section);

        BigDecimal duration = asset.getDurationSeconds() != null ? asset.getDurationSeconds() : BigDecimal.ZERO;

        // One heartbeat at a time per (user, lesson): the row is locked until this
        // transaction commits, so a burst of parallel requests is applied in sequence
        // and each one sees the time the previous one was recorded.
        boolean firstBeat = videoProgressRepository.insertIfAbsent(user.getId(), section.getId()) > 0;
        VideoProgress vp = videoProgressRepository.lockByUserAndSection(user, section).orElseThrow(() -> notFound("Progress"));

        BigDecimal prevFurthest = vp.getFurthestPositionSeconds();
        // Anti-cheat: furthest-watched may only advance as fast as real time passes
        // since the previous heartbeat (x1.5 for jitter, capped so a long pause grants
        // nothing extra). No fixed allowance per request, so sending many requests
        // earns nothing. The very first heartbeat may credit one heartbeat interval, as is
        // (there is no elapsed time to be jittery about).
        Instant prevUpdate = vp.getUpdatedAt();
        double allowanceSec = firstBeat || prevUpdate == null
                ? FIRST_BEAT_ALLOWANCE_SEC
                : Math.min(Math.max(0, (Instant.now().toEpochMilli() - prevUpdate.toEpochMilli()) / 1000.0), 30) * 1.5;
        BigDecimal maxFurthest = prevFurthest.add(BigDecimal.valueOf(allowanceSec));

        BigDecimal reported = beat.furthestPositionSec() != null ? beat.furthestPositionSec() : BigDecimal.ZERO;
        if (reported.signum() < 0) {
            reported = BigDecimal.ZERO;
        }
        reported = reported.min(maxFurthest);
        if (duration.signum() > 0 && reported.compareTo(duration) > 0) {
            reported = duration;
        }
        // Monotonic max — the server only ever raises furthest-watched.
        BigDecimal furthest = prevFurthest.max(reported);
        vp.setFurthestPositionSeconds(furthest);
        if (beat.positionSec() != null) {
            vp.setLastPositionSeconds(beat.positionSec());
        }

        BigDecimal pct = duration.signum() > 0
                ? furthest.multiply(BigDecimal.valueOf(100)).divide(duration, 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        if (pct.compareTo(BigDecimal.valueOf(100)) > 0) {
            pct = BigDecimal.valueOf(100);
        }
        vp.setWatchPercentage(pct);

        if (vp.getStatus() != ContentStatus.COMPLETED) {
            boolean complete = duration.signum() > 0 && pct.compareTo(BigDecimal.valueOf(platformSettingsService.completionThresholdPct())) >= 0;
            if (complete) {
                vp.setStatus(ContentStatus.COMPLETED);
                vp.setCompletedAt(Instant.now());
            } else {
                vp.setStatus(ContentStatus.IN_PROGRESS);
            }
        }
        videoProgressRepository.save(vp);
        return new ProgressState(vp.getFurthestPositionSeconds(), vp.getWatchPercentage(), vp.isCompleted());
    }

    /** Admin: accept an MP4, (re)create the section's asset, and transcode to HLS async. */
    @Transactional
    public AssetStatus upload(String courseSlug, int sectionPosition, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No file uploaded");
        }
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));

        VideoAsset asset = videoAssetRepository.findBySection(section)
                .orElseGet(() -> VideoAsset.builder().section(section).build());
        asset.setStatus(VideoAssetStatus.PROCESSING);
        asset.setHlsManifestKey(null);
        asset.setDurationSeconds(null);
        asset = videoAssetRepository.save(asset);

        Path src;
        try {
            src = Files.createTempFile("upload-" + asset.getId() + "-", ".mp4");
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, src, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not store upload");
        }
        transcodeService.submit(asset.getId(), src);
        return toStatus(asset);
    }

    @Transactional(readOnly = true)
    public AssetStatus assetStatus(String courseSlug, int sectionPosition) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));
        return videoAssetRepository.findBySection(section)
                .map(VideoService::toStatus)
                .orElse(new AssetStatus("NONE", null, false));
    }

    private static AssetStatus toStatus(VideoAsset a) {
        return new AssetStatus(a.getStatus().name(), a.getDurationSeconds(), a.isReady());
    }

    private ResponseStatusException notFound(String what) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, what + " not found");
    }
}
