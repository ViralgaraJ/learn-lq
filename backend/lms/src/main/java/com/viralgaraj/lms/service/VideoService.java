package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.ReviewProgress;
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
import com.viralgaraj.lms.repository.QuizAttemptRepository;
import com.viralgaraj.lms.repository.QuizRepository;
import com.viralgaraj.lms.repository.ReviewProgressRepository;
import com.viralgaraj.lms.repository.SectionRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.repository.VideoProgressRepository;
import com.viralgaraj.lms.security.StreamTokenService;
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
import java.time.Duration;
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
    private final ProgressCalculationService progressCalculationService;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final VideoTranscodeService transcodeService;
    private final CompanyCatalogService companyCatalogService;
    private final ReviewProgressRepository reviewProgressRepository;
    private final StreamTokenService streamTokenService;

    private final PlatformSettingsService platformSettingsService;

    @Transactional(readOnly = true)
    public PlaybackGrant playback(UUID userId, String courseSlug, int sectionPosition) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));
        User user = userRepository.findById(userId).orElseThrow(() -> notFound("User"));

        assertUnlocked(user, course, section);
        VideoAsset asset = readyAsset(section);

        VideoProgress vp = videoProgressRepository.findByUserAndSection(user, section).orElse(null);
        assertNotMovedOn(user, course, section, vp);
        Integer limit = employeeRewatchLimitFor(user, section, vp);
        if (limit == null) {
            return playbackGrant(asset, user, vp, null, false);
        }
        Rewatch state = rewatchState(limit, vp.getRewatchCount(), vp.getLastRewatchAt(), asset);
        if (state == Rewatch.USED_UP) {
            throw rewatchRefused(limit, "finished lessons");
        }
        return playbackGrant(asset, user, vp, limit, state == Rewatch.AVAILABLE);
    }

    /**
     * Starts watching a finished lesson again, using up one of its rewatches when a limit is
     * set. Opening it again while that rewatch is still going (see {@link #rewatchState})
     * doesn't use up another.
     */
    @Transactional
    public PlaybackGrant startRewatch(UUID userId, String courseSlug, int sectionPosition) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));
        User user = userRepository.findById(userId).orElseThrow(() -> notFound("User"));

        assertUnlocked(user, course, section);
        VideoAsset asset = readyAsset(section);

        // Locked so two clicks at once can't both start a rewatch on the last one left.
        VideoProgress vp = videoProgressRepository.lockByUserAndSection(user, section).orElse(null);
        assertNotMovedOn(user, course, section, vp);
        Integer limit = employeeRewatchLimitFor(user, section, vp);
        if (limit == null) {
            return playbackGrant(asset, user, vp, null, false);
        }
        Rewatch state = rewatchState(limit, vp.getRewatchCount(), vp.getLastRewatchAt(), asset);
        if (state == Rewatch.USED_UP) {
            throw rewatchRefused(limit, "finished lessons");
        }
        if (state == Rewatch.AVAILABLE) {
            vp.setRewatchCount(vp.getRewatchCount() + 1);
            vp.setLastRewatchAt(Instant.now());
            videoProgressRepository.save(vp);
        }
        return playbackGrant(asset, user, vp, limit, false);
    }

    /**
     * A finished lesson can be watched again only until the employee starts the next lesson
     * in the series: once they've moved on, the earlier one is closed, whatever rewatches are left.
     */
    private void assertNotMovedOn(User user, Course course, Section section, VideoProgress vp) {
        if (vp == null || !vp.isCompleted() || !isLessonFinished(user, section)) {
            return;
        }
        UUID companyId = user.getCompany() != null ? user.getCompany().getId() : null;
        Section next = companyCatalogService.nextEffective(course, section, companyId);
        if (next == null) {
            return;
        }
        boolean startedNext = videoProgressRepository.findByUserAndSection(user, next)
                .map(p -> p.isCompleted() || p.getFurthestPositionSeconds().signum() > 0)
                .orElse(false);
        if (startedNext) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "You've moved on to the next lesson, so this one can't be watched again");
        }
    }

    /** The rewatch limit that applies to this lesson for an employee: null when it isn't finished or there is none. */
    private Integer employeeRewatchLimitFor(User user, Section section, VideoProgress vp) {
        if (vp == null || !vp.isCompleted()) {
            return null;
        }
        Integer limit = platformSettingsService.employeeRewatchLimit();
        // Until the quiz is passed the video stays open, to study from before trying again.
        return limit != null && isLessonFinished(user, section) ? limit : null;
    }

    private PlaybackGrant playbackGrant(VideoAsset asset, User user, VideoProgress vp, Integer limit, boolean confirm) {
        BigDecimal furthest = vp != null ? vp.getFurthestPositionSeconds() : BigDecimal.ZERO;
        // The client reports the last position, so it's only trusted up to what was really watched.
        BigDecimal last = vp != null && vp.getLastPositionSeconds() != null
                ? vp.getLastPositionSeconds().max(BigDecimal.ZERO).min(furthest)
                : BigDecimal.ZERO;
        boolean completed = vp != null && vp.isCompleted();
        return new PlaybackGrant(confirm ? null : manifestUrl(asset, user.getId()), asset.getDurationSeconds(),
                furthest, last, completed, limit, vp != null ? vp.getRewatchCount() : 0, confirm);
    }

    /**
     * Admin/HR review of a lesson video. No drip or sequence gating, and it never counts as
     * anyone's training. Admins may skip ahead and nothing is recorded; HR watches without
     * fast-forward, only lessons in their company's curriculum, and how far they got is kept
     * (review_progress) so the HR rewatch limit can apply once they have watched it to the end.
     */
    @Transactional(readOnly = true)
    public ReviewGrant review(Role role, UUID companyId, UUID userId, String courseSlug, int sectionPosition) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));

        boolean admin = role == Role.ADMIN;
        if (!admin) {
            assertInCurriculum(course, section, companyId);
        }
        VideoAsset asset = readyAsset(section);
        if (admin) {
            return new ReviewGrant(manifestUrl(asset, userId), asset.getDurationSeconds(), true, false, BigDecimal.ZERO,
                    null, 0, false);
        }

        ReviewProgress rp = reviewProgressRepository.findByUserAndSection(userRepository.getReferenceById(userId), section)
                .orElse(null);
        Integer limit = hrRewatchLimitFor(rp);
        if (limit == null) {
            return reviewGrant(asset, userId, rp, null, false);
        }
        Rewatch state = rewatchState(limit, rp.getRewatchCount(), rp.getLastRewatchAt(), asset);
        if (state == Rewatch.USED_UP) {
            throw rewatchRefused(limit, "lessons you've reviewed");
        }
        return reviewGrant(asset, userId, rp, limit, state == Rewatch.AVAILABLE);
    }

    /** HR: starts watching a reviewed lesson again, using up one of the HR rewatches when a limit is set. */
    @Transactional
    public ReviewGrant startReviewRewatch(UUID userId, UUID companyId, String courseSlug, int sectionPosition) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));
        assertInCurriculum(course, section, companyId);
        VideoAsset asset = readyAsset(section);
        User user = userRepository.findById(userId).orElseThrow(() -> notFound("User"));

        ReviewProgress rp = reviewProgressRepository.lockByUserAndSection(user, section).orElse(null);
        Integer limit = hrRewatchLimitFor(rp);
        if (limit == null) {
            return reviewGrant(asset, userId, rp, null, false);
        }
        Rewatch state = rewatchState(limit, rp.getRewatchCount(), rp.getLastRewatchAt(), asset);
        if (state == Rewatch.USED_UP) {
            throw rewatchRefused(limit, "lessons you've reviewed");
        }
        if (state == Rewatch.AVAILABLE) {
            rp.setRewatchCount(rp.getRewatchCount() + 1);
            rp.setLastRewatchAt(Instant.now());
            reviewProgressRepository.save(rp);
        }
        return reviewGrant(asset, userId, rp, limit, false);
    }

    private Integer hrRewatchLimitFor(ReviewProgress rp) {
        return rp != null && rp.isCompleted() ? platformSettingsService.hrRewatchLimit() : null;
    }

    private ReviewGrant reviewGrant(VideoAsset asset, UUID userId, ReviewProgress rp, Integer limit, boolean confirm) {
        BigDecimal furthest = rp != null ? rp.getFurthestPositionSeconds() : BigDecimal.ZERO;
        return new ReviewGrant(confirm ? null : manifestUrl(asset, userId), asset.getDurationSeconds(), false, true,
                furthest, limit, rp != null ? rp.getRewatchCount() : 0, confirm);
    }

    private void assertInCurriculum(Course course, Section section, UUID companyId) {
        if (companyId == null || companyCatalogService.effectiveIndex(course, section, companyId) < 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This lesson isn't part of your company's curriculum");
        }
    }

    private VideoAsset readyAsset(Section section) {
        return videoAssetRepository.findBySection(section)
                .filter(VideoAsset::isReady)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No video uploaded for this lesson"));
    }

    /** Where someone stands with rewatching a finished lesson that has a limit. */
    enum Rewatch {
        /** A rewatch started recently is still going: opening the lesson again continues it. */
        IN_PROGRESS,
        /** They may start another one (it uses one up). */
        AVAILABLE,
        /** None left. */
        USED_UP
    }

    /**
     * A rewatch lasts as long as a stream link does (three times the video's length, at least
     * an hour), so a reload or a dropped connection part-way through doesn't use up another.
     */
    static Rewatch rewatchState(int limit, int used, Instant lastStarted, VideoAsset asset) {
        if (lastStarted != null && used > 0) {
            Duration length = asset.getDurationSeconds() != null
                    ? Duration.ofSeconds(asset.getDurationSeconds().longValue())
                    : null;
            if (lastStarted.plus(StreamTokenService.lifetime(length)).isAfter(Instant.now())) {
                return Rewatch.IN_PROGRESS;
            }
        }
        return used < limit ? Rewatch.AVAILABLE : Rewatch.USED_UP;
    }

    private static ResponseStatusException rewatchRefused(int limit, String what) {
        String reason = limit == 0
                ? "Rewatching " + what + " is turned off"
                : "You've used all " + limit + (limit == 1 ? " rewatch" : " rewatches") + " of this lesson";
        return new ResponseStatusException(HttpStatus.FORBIDDEN, reason);
    }

    /** Stream URL that only {@code userId} can load, for a few times the video's length. */
    private String manifestUrl(VideoAsset asset, UUID userId) {
        Duration length = asset.getDurationSeconds() != null
                ? Duration.ofSeconds(asset.getDurationSeconds().longValue())
                : null;
        return "/videos/stream/" + streamTokenService.issue(asset.getId(), userId, length) + "/master.m3u8";
    }

    /** Series open, drip-window unlocked AND the previous lesson (in this company's curriculum order) already completed. */
    private void assertUnlocked(User user, Course course, Section section) {
        UUID companyId = user.getCompany() != null ? user.getCompany().getId() : null;
        int idx = companyCatalogService.effectiveIndex(course, section, companyId);
        if (idx < 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This lesson isn't part of your curriculum");
        }

        LocalDate today = LocalDate.now();
        LocalDate effStart = progressCalculationService.seriesStart(user, course);
        if (effStart == null) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Finish the previous series first");
        }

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

        BigDecimal furthest = creditedFurthest(vp.getFurthestPositionSeconds(), vp.getUpdatedAt(), firstBeat,
                beat.furthestPositionSec(), duration);
        vp.setFurthestPositionSeconds(furthest);
        if (beat.positionSec() != null) {
            vp.setLastPositionSeconds(beat.positionSec());
        }

        BigDecimal pct = percentOf(furthest, duration);
        vp.setWatchPercentage(pct);

        if (vp.getStatus() != ContentStatus.COMPLETED) {
            if (reachedThreshold(pct, duration)) {
                vp.setStatus(ContentStatus.COMPLETED);
                vp.setCompletedAt(Instant.now());
            } else {
                vp.setStatus(ContentStatus.IN_PROGRESS);
            }
        }
        videoProgressRepository.save(vp);
        return new ProgressState(vp.getFurthestPositionSeconds(), vp.getWatchPercentage(), vp.isCompleted());
    }

    /**
     * HR review heartbeat: same anti-cheat as {@link #heartbeat}, but kept in review_progress
     * so it never counts as training. Once the completion threshold is reached the review is
     * finished, which only matters when HR rewatching is turned off.
     */
    @Transactional
    public ProgressState reviewHeartbeat(UUID userId, UUID companyId, String courseSlug, int sectionPosition,
                                         ProgressHeartbeat beat) {
        Course course = courseRepository.findBySlug(courseSlug).orElseThrow(() -> notFound("Course"));
        Section section = sectionRepository.findByCourseAndPosition(course, sectionPosition).orElseThrow(() -> notFound("Section"));
        assertInCurriculum(course, section, companyId);
        User user = userRepository.findById(userId).orElseThrow(() -> notFound("User"));
        VideoAsset asset = videoAssetRepository.findBySection(section).orElseThrow(() -> notFound("Video"));
        BigDecimal duration = asset.getDurationSeconds() != null ? asset.getDurationSeconds() : BigDecimal.ZERO;

        boolean firstBeat = reviewProgressRepository.insertIfAbsent(user.getId(), section.getId()) > 0;
        ReviewProgress rp = reviewProgressRepository.lockByUserAndSection(user, section).orElseThrow(() -> notFound("Progress"));
        BigDecimal furthest = creditedFurthest(rp.getFurthestPositionSeconds(), rp.getUpdatedAt(), firstBeat,
                beat.furthestPositionSec(), duration);
        rp.setFurthestPositionSeconds(furthest);
        BigDecimal pct = percentOf(furthest, duration);
        if (!rp.isCompleted() && reachedThreshold(pct, duration)) {
            rp.setCompletedAt(Instant.now());
        }
        reviewProgressRepository.save(rp);
        return new ProgressState(furthest, pct, rp.isCompleted());
    }

    /**
     * The new furthest-watched point for a heartbeat. Anti-cheat: it may only advance as
     * fast as real time passes since the previous heartbeat (x1.5 for jitter, capped so a
     * long pause grants nothing extra). No fixed allowance per request, so sending many
     * requests earns nothing. The very first heartbeat may credit one heartbeat interval, as
     * is (there is no elapsed time to be jittery about). It never moves back.
     */
    private static BigDecimal creditedFurthest(BigDecimal prevFurthest, Instant prevUpdate, boolean firstBeat,
                                               BigDecimal reportedFurthest, BigDecimal duration) {
        double allowanceSec = firstBeat || prevUpdate == null
                ? FIRST_BEAT_ALLOWANCE_SEC
                : Math.min(Math.max(0, (Instant.now().toEpochMilli() - prevUpdate.toEpochMilli()) / 1000.0), 30) * 1.5;
        BigDecimal maxFurthest = prevFurthest.add(BigDecimal.valueOf(allowanceSec));

        BigDecimal reported = reportedFurthest != null ? reportedFurthest : BigDecimal.ZERO;
        if (reported.signum() < 0) {
            reported = BigDecimal.ZERO;
        }
        reported = reported.min(maxFurthest);
        if (duration.signum() > 0 && reported.compareTo(duration) > 0) {
            reported = duration;
        }
        return prevFurthest.max(reported);
    }

    private static BigDecimal percentOf(BigDecimal furthest, BigDecimal duration) {
        BigDecimal pct = duration.signum() > 0
                ? furthest.multiply(BigDecimal.valueOf(100)).divide(duration, 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        return pct.min(BigDecimal.valueOf(100));
    }

    private boolean reachedThreshold(BigDecimal pct, BigDecimal duration) {
        return duration.signum() > 0 && pct.compareTo(BigDecimal.valueOf(platformSettingsService.completionThresholdPct())) >= 0;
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
