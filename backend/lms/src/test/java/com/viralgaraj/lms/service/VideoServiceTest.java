package com.viralgaraj.lms.service;

import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.ReviewProgress;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoAsset;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.domain.enums.QuizQuestionType;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.VideoDtos.PlaybackGrant;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class VideoServiceTest {

    @Mock CourseRepository courseRepository;
    @Mock SectionRepository sectionRepository;
    @Mock UserRepository userRepository;
    @Mock VideoAssetRepository videoAssetRepository;
    @Mock VideoProgressRepository videoProgressRepository;
    @Mock ProgressCalculationService progressCalculationService;
    @Mock QuizRepository quizRepository;
    @Mock QuizAttemptRepository quizAttemptRepository;
    @Mock VideoTranscodeService transcodeService;
    @Mock PlatformSettingsService platformSettingsService;
    @Mock CompanyCatalogService companyCatalogService;
    @Mock ReviewProgressRepository reviewProgressRepository;
    @Mock StreamTokenService streamTokenService;
    @InjectMocks VideoService videoService;

    private final Company acme = Fixtures.company("Acme");
    private final User user = Fixtures.employee(acme, "Al Ice");
    private final User hr = Fixtures.user(acme, Role.HR, "Har Ry");

    @BeforeEach
    void setup() {
        CatalogStubs.identity(companyCatalogService);
    }

    private Course courseStarting(LocalDate start) {
        return Fixtures.course("c", 1, start, 3);
    }

    private void baseStubs(Course course, int position, Section section) {
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(sectionRepository.findByCourseAndPosition(course, position)).thenReturn(Optional.of(section));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        // The employee's series opens on the date the test's course was built with.
        lenient().when(progressCalculationService.seriesStart(user, course)).thenReturn(course.getDefaultStartDate());
    }

    private VideoAsset readyAsset(Section section) {
        return VideoAsset.builder().id(UUID.randomUUID()).section(section)
                .status(VideoAssetStatus.READY).durationSeconds(BigDecimal.valueOf(600)).build();
    }

    @Test
    void playbackThrowsWhenCourseMissing() {
        when(courseRepository.findBySlug("c")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void lockedLessonIsForbidden() {
        Course course = courseStarting(LocalDate.now().plusDays(10)); // not unlocked
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("not unlocked");
    }

    @Test
    void lessonInASeriesThatHasNotOpenedIsForbidden() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(progressCalculationService.seriesStart(user, course)).thenReturn(null); // previous series unfinished
        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("previous series");
    }

    @Test
    void firstLessonWithoutAssetReturnsNotFound() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("No video");
    }

    @Test
    void unlockedFirstLessonGrantsPlayback() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.empty());

        PlaybackGrant grant = videoService.playback(user.getId(), "c", 1);
        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        assertThat(grant.completed()).isFalse();
        assertThat(grant.lastPositionSeconds()).isEqualByComparingTo("0");
    }

    @Test
    void playbackResumesAtLastPositionButNeverPastFurthestWatched() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        com.viralgaraj.lms.domain.VideoProgress vp = com.viralgaraj.lms.domain.VideoProgress.builder().user(user).section(s1).build();
        vp.setFurthestPositionSeconds(BigDecimal.valueOf(120));
        vp.setLastPositionSeconds(BigDecimal.valueOf(75));
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.of(vp));

        assertThat(videoService.playback(user.getId(), "c", 1).lastPositionSeconds()).isEqualByComparingTo("75");

        // The last position is client-reported: a value past what was really watched is capped.
        vp.setLastPositionSeconds(BigDecimal.valueOf(500));
        assertThat(videoService.playback(user.getId(), "c", 1).lastPositionSeconds()).isEqualByComparingTo("120");
    }

    @Test
    void secondLessonBlockedUntilPreviousVideoCompleted() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        Section s2 = course.getSections().get(1);
        baseStubs(course, 2, s2);
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.empty()); // prev not watched

        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 2))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("previous lesson");
    }

    @Test
    void secondLessonBlockedWhenPreviousQuizNotPassed() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        Section s2 = course.getSections().get(1);
        baseStubs(course, 2, s2);
        when(videoProgressRepository.findByUserAndSection(user, s1))
                .thenReturn(Optional.of(Fixtures.completedVideo(user, s1, null))); // video done
        Quiz quiz = Fixtures.quiz(course, s1, "Q", 60, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findBySection(s1)).thenReturn(Optional.of(quiz));
        when(quizAttemptRepository.findByUserAndQuizOrderByAttemptNumberAsc(user, quiz))
                .thenReturn(List.of(Fixtures.attempt(user, quiz, 1, 20, false))); // not passed

        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 2))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("previous lesson");
    }

    @Test
    void secondLessonUnlockedWhenPreviousFinished() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        Section s2 = course.getSections().get(1);
        baseStubs(course, 2, s2);
        when(videoProgressRepository.findByUserAndSection(user, s1))
                .thenReturn(Optional.of(Fixtures.completedVideo(user, s1, null)));
        when(quizRepository.findBySection(s1)).thenReturn(Optional.empty()); // no quiz gating
        when(videoAssetRepository.findBySection(s2)).thenReturn(Optional.of(readyAsset(s2)));
        when(videoProgressRepository.findByUserAndSection(user, s2)).thenReturn(Optional.empty());

        PlaybackGrant grant = videoService.playback(user.getId(), "c", 2);
        assertThat(grant.manifestUrl()).contains("/master.m3u8");
    }

    // ─── Rewatching a finished lesson ────────────────────────────────────────

    /** Lesson 1 finished (video watched, no quiz), with this many rewatches used, the latest started at {@code last}. */
    private VideoProgress finishedLesson(Course course, Section s1, int used, java.time.Instant last) {
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        VideoProgress vp = Fixtures.completedVideo(user, s1, null);
        vp.setRewatchCount(used);
        vp.setLastRewatchAt(last);
        lenient().when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.of(vp));
        lenient().when(videoProgressRepository.lockByUserAndSection(user, s1)).thenReturn(Optional.of(vp));
        lenient().when(quizRepository.findBySection(s1)).thenReturn(Optional.empty());
        return vp;
    }

    private static final java.time.Instant LONG_AGO = java.time.Instant.now().minus(java.time.Duration.ofDays(2));

    @Test
    void finishedLessonReplaysFreelyWithoutALimit() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        finishedLesson(course, s1, 0, null);
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(null);

        PlaybackGrant grant = videoService.playback(user.getId(), "c", 1);

        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        assertThat(grant.rewatchConfirmRequired()).isFalse();
        assertThat(grant.rewatchLimit()).isNull();
    }

    @Test
    void aLimitOfZeroTurnsRewatchingOff() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        finishedLesson(course, s1, 0, null);
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(0);

        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Rewatching finished lessons is turned off");
        assertThatThrownBy(() -> videoService.startRewatch(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("turned off");
    }

    @Test
    void withALimitTheLessonAsksBeforeUsingARewatchAndHandsOutNoStream() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        finishedLesson(course, s1, 1, LONG_AGO);
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(3);

        PlaybackGrant grant = videoService.playback(user.getId(), "c", 1);

        assertThat(grant.rewatchConfirmRequired()).isTrue();
        assertThat(grant.manifestUrl()).isNull();
        assertThat(grant.rewatchLimit()).isEqualTo(3);
        assertThat(grant.rewatchesUsed()).isEqualTo(1);
    }

    @Test
    void startingARewatchUsesOneUpAndHandsOutTheStream() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        VideoProgress vp = finishedLesson(course, s1, 1, LONG_AGO);
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(3);

        PlaybackGrant grant = videoService.startRewatch(user.getId(), "c", 1);

        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        assertThat(grant.rewatchesUsed()).isEqualTo(2);
        assertThat(vp.getRewatchCount()).isEqualTo(2);
        assertThat(vp.getLastRewatchAt()).isAfter(LONG_AGO);
        verify(videoProgressRepository).save(vp);
    }

    @Test
    void reopeningDuringARewatchContinuesItWithoutUsingAnother() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        // The last one left was started a minute ago: a reload carries on with it.
        VideoProgress vp = finishedLesson(course, s1, 2, java.time.Instant.now().minusSeconds(60));
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(2);

        PlaybackGrant grant = videoService.playback(user.getId(), "c", 1);
        assertThat(grant.rewatchConfirmRequired()).isFalse();
        assertThat(grant.manifestUrl()).contains("/master.m3u8");

        videoService.startRewatch(user.getId(), "c", 1);
        assertThat(vp.getRewatchCount()).isEqualTo(2);
        verify(videoProgressRepository, never()).save(any());
    }

    @Test
    void onceEveryRewatchIsUsedTheLessonIsRefused() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        VideoProgress vp = finishedLesson(course, s1, 2, LONG_AGO);
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(2);

        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("You've used all 2 rewatches of this lesson");
        assertThatThrownBy(() -> videoService.startRewatch(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("You've used all 2 rewatches");
        assertThat(vp.getRewatchCount()).isEqualTo(2);
    }

    @Test
    void onceTheNextLessonIsStartedAFinishedLessonIsClosedWhateverIsLeft() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        Section s2 = course.getSections().get(1);
        VideoProgress vp = finishedLesson(course, s1, 0, null);
        VideoProgress next = VideoProgress.builder().user(user).section(s2)
                .furthestPositionSeconds(BigDecimal.valueOf(12)).build();
        when(videoProgressRepository.findByUserAndSection(user, s2)).thenReturn(Optional.of(next));
        lenient().when(platformSettingsService.employeeRewatchLimit()).thenReturn(null);

        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("moved on to the next lesson");
        assertThatThrownBy(() -> videoService.startRewatch(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("moved on to the next lesson");
        assertThat(vp.getRewatchCount()).isZero();
        verify(videoProgressRepository, never()).save(any());
    }

    @Test
    void aFinishedLessonStaysOpenUntilTheNextOneIsActuallyPlayed() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        Section s2 = course.getSections().get(1);
        finishedLesson(course, s1, 0, null);
        // A row for the next lesson with nothing watched yet doesn't count as moving on.
        VideoProgress next = VideoProgress.builder().user(user).section(s2).build();
        when(videoProgressRepository.findByUserAndSection(user, s2)).thenReturn(Optional.of(next));
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(null);

        PlaybackGrant grant = videoService.playback(user.getId(), "c", 1);
        assertThat(grant.manifestUrl()).contains("/master.m3u8");
    }

    @Test
    void watchedLessonWithQuizStillToPassReplaysWhateverTheLimit() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        finishedLesson(course, s1, 0, null);
        Quiz quiz = Fixtures.quiz(course, s1, "Q", 60, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findBySection(s1)).thenReturn(Optional.of(quiz));
        when(quizAttemptRepository.findByUserAndQuizOrderByAttemptNumberAsc(user, quiz))
                .thenReturn(List.of(Fixtures.attempt(user, quiz, 1, 20, false)));
        when(platformSettingsService.employeeRewatchLimit()).thenReturn(0);

        // Failed the quiz: the video stays open so they can study it before trying again.
        PlaybackGrant grant = videoService.playback(user.getId(), "c", 1);
        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        assertThat(grant.rewatchLimit()).isNull();
    }

    @Test
    void aLessonNotFinishedYetIgnoresTheLimit() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.empty());

        PlaybackGrant grant = videoService.playback(user.getId(), "c", 1);

        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        verify(platformSettingsService, never()).employeeRewatchLimit();
    }

    // ─── Heartbeat anti-cheat ────────────────────────────────────────────────

    @Test
    void firstHeartbeatCreditsAtMostTenSeconds() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.insertIfAbsent(user.getId(), s1.getId())).thenReturn(1);
        com.viralgaraj.lms.domain.VideoProgress vp = com.viralgaraj.lms.domain.VideoProgress.builder().user(user).section(s1).build();
        when(videoProgressRepository.lockByUserAndSection(user, s1)).thenReturn(Optional.of(vp));
        lenient().when(platformSettingsService.completionThresholdPct()).thenReturn(90);

        var state = videoService.heartbeat(user.getId(), "c", 1, new com.viralgaraj.lms.dto.VideoDtos.ProgressHeartbeat(
                BigDecimal.valueOf(9999), BigDecimal.valueOf(9999), BigDecimal.valueOf(9999)));

        assertThat(state.furthestPositionSeconds()).isEqualByComparingTo("10");
        assertThat(state.completed()).isFalse();
    }

    // ─── Admin/HR review ─────────────────────────────────────────────────────

    private void reviewStubs(Course course, int position, Section section) {
        when(courseRepository.findBySlug("c")).thenReturn(Optional.of(course));
        when(sectionRepository.findByCourseAndPosition(course, position)).thenReturn(Optional.of(section));
    }

    @Test
    void adminReviewsAnyLessonWithSeekAndNothingRecorded() {
        Course course = courseStarting(LocalDate.now().plusDays(10)); // not unlocked for employees
        Section s3 = course.getSections().get(2);                     // and the earlier lessons aren't done
        reviewStubs(course, 3, s3);
        when(videoAssetRepository.findBySection(s3)).thenReturn(Optional.of(readyAsset(s3)));

        ReviewGrant grant = videoService.review(Role.ADMIN, null, user.getId(), "c", 3);

        assertThat(grant.canSeek()).isTrue();
        assertThat(grant.tracksProgress()).isFalse();
        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        verifyNoInteractions(videoProgressRepository, progressCalculationService, quizAttemptRepository, reviewProgressRepository);
    }

    @Test
    void hrReviewsOwnCurriculumWithoutSeek() {
        Course course = courseStarting(LocalDate.now().plusDays(10));
        Section s2 = course.getSections().get(1);
        reviewStubs(course, 2, s2);
        when(videoAssetRepository.findBySection(s2)).thenReturn(Optional.of(readyAsset(s2)));

        ReviewGrant grant = videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 2);

        assertThat(grant.canSeek()).isFalse();
        assertThat(grant.tracksProgress()).isTrue();
        verifyNoInteractions(videoProgressRepository, progressCalculationService, quizAttemptRepository);
    }

    private ReviewProgress reviewed(Section section) {
        ReviewProgress rp = ReviewProgress.builder().user(hr).section(section).build();
        rp.setFurthestPositionSeconds(BigDecimal.valueOf(600));
        rp.setCompletedAt(java.time.Instant.now());
        return rp;
    }

    private ReviewProgress hrReviewed(Course course, Section s1, int used, java.time.Instant last) {
        reviewStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        lenient().when(userRepository.getReferenceById(hr.getId())).thenReturn(hr);
        lenient().when(userRepository.findById(hr.getId())).thenReturn(Optional.of(hr));
        ReviewProgress rp = reviewed(s1);
        rp.setRewatchCount(used);
        rp.setLastRewatchAt(last);
        lenient().when(reviewProgressRepository.findByUserAndSection(hr, s1)).thenReturn(Optional.of(rp));
        lenient().when(reviewProgressRepository.lockByUserAndSection(hr, s1)).thenReturn(Optional.of(rp));
        return rp;
    }

    @Test
    void hrReviewsAFinishedLessonAgainFreelyWithoutALimit() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        hrReviewed(course, s1, 0, null);
        when(platformSettingsService.hrRewatchLimit()).thenReturn(null);

        ReviewGrant grant = videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 1);

        assertThat(grant.furthestPositionSeconds()).isEqualByComparingTo("600");
        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        assertThat(grant.rewatchConfirmRequired()).isFalse();
    }

    @Test
    void hrLimitOfZeroTurnsReviewingAgainOff() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        hrReviewed(course, s1, 0, null);
        when(platformSettingsService.hrRewatchLimit()).thenReturn(0);

        assertThatThrownBy(() -> videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Rewatching lessons you've reviewed is turned off");
    }

    @Test
    void hrRewatchesAreCountedAgainstTheirOwnLimit() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        ReviewProgress rp = hrReviewed(course, s1, 0, null);
        when(platformSettingsService.hrRewatchLimit()).thenReturn(1);

        ReviewGrant ask = videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 1);
        assertThat(ask.rewatchConfirmRequired()).isTrue();
        assertThat(ask.manifestUrl()).isNull();

        ReviewGrant started = videoService.startReviewRewatch(hr.getId(), acme.getId(), "c", 1);
        assertThat(started.manifestUrl()).contains("/master.m3u8");
        assertThat(rp.getRewatchCount()).isEqualTo(1);
        verify(platformSettingsService, never()).employeeRewatchLimit();

        // Later, with the one rewatch used and over:
        rp.setLastRewatchAt(LONG_AGO);
        assertThatThrownBy(() -> videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("You've used all 1 rewatch of this lesson");
    }

    @Test
    void adminReviewsRegardlessOfTheHrRewatchSetting() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));

        videoService.review(Role.ADMIN, null, user.getId(), "c", 1);

        verifyNoInteractions(reviewProgressRepository);
    }

    @Test
    void hrReviewHeartbeatFinishesTheReviewAtTheThreshold() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(userRepository.findById(hr.getId())).thenReturn(Optional.of(hr));
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        ReviewProgress rp = ReviewProgress.builder().user(hr).section(s1).build();
        rp.setFurthestPositionSeconds(BigDecimal.valueOf(560));
        rp.setUpdatedAt(java.time.Instant.now().minusSeconds(10));
        when(reviewProgressRepository.insertIfAbsent(hr.getId(), s1.getId())).thenReturn(0);
        when(reviewProgressRepository.lockByUserAndSection(hr, s1)).thenReturn(Optional.of(rp));
        when(platformSettingsService.completionThresholdPct()).thenReturn(95);

        var state = videoService.reviewHeartbeat(hr.getId(), acme.getId(), "c", 1,
                new com.viralgaraj.lms.dto.VideoDtos.ProgressHeartbeat(BigDecimal.valueOf(572), BigDecimal.valueOf(572), BigDecimal.valueOf(572)));

        assertThat(state.completed()).isTrue();
        assertThat(rp.isCompleted()).isTrue();
        verifyNoInteractions(videoProgressRepository);
    }

    @Test
    void hrReviewHeartbeatCannotJumpAhead() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(userRepository.findById(hr.getId())).thenReturn(Optional.of(hr));
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        ReviewProgress rp = ReviewProgress.builder().user(hr).section(s1).build();
        when(reviewProgressRepository.insertIfAbsent(hr.getId(), s1.getId())).thenReturn(1);
        when(reviewProgressRepository.lockByUserAndSection(hr, s1)).thenReturn(Optional.of(rp));
        lenient().when(platformSettingsService.completionThresholdPct()).thenReturn(95);

        var state = videoService.reviewHeartbeat(hr.getId(), acme.getId(), "c", 1,
                new com.viralgaraj.lms.dto.VideoDtos.ProgressHeartbeat(BigDecimal.valueOf(600), BigDecimal.valueOf(600), BigDecimal.valueOf(600)));

        assertThat(state.furthestPositionSeconds()).isEqualByComparingTo("10");
        assertThat(state.completed()).isFalse();
    }

    @Test
    void hrReviewHeartbeatOutsideTheirCurriculumIsNotFound() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(companyCatalogService.effectiveIndex(course, s1, acme.getId())).thenReturn(-1);

        assertThatThrownBy(() -> videoService.reviewHeartbeat(hr.getId(), acme.getId(), "c", 1,
                new com.viralgaraj.lms.dto.VideoDtos.ProgressHeartbeat(BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ONE)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("curriculum");
        verifyNoInteractions(reviewProgressRepository);
    }

    @Test
    void hrCannotReviewLessonOutsideTheirCurriculum() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(companyCatalogService.effectiveIndex(course, s1, acme.getId())).thenReturn(-1);

        assertThatThrownBy(() -> videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("curriculum");
    }

    @Test
    void hrWithoutCompanyCannotReview() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);

        assertThatThrownBy(() -> videoService.review(Role.HR, null, hr.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("curriculum");
    }

    @Test
    void reviewWithoutReadyVideoReturnsNotFound() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> videoService.review(Role.ADMIN, null, user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("No video");
    }
}
