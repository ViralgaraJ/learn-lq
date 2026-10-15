package com.viralgaraj.lms.service;

import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Quiz;
import com.viralgaraj.lms.domain.ReviewProgress;
import com.viralgaraj.lms.domain.Section;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.VideoAsset;
import com.viralgaraj.lms.domain.enums.QuizQuestionType;
import com.viralgaraj.lms.domain.enums.VideoAssetStatus;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.VideoDtos.PlaybackGrant;
import com.viralgaraj.lms.dto.VideoDtos.ReviewGrant;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.EmployeeScheduleRepository;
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
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class VideoServiceTest {

    @Mock CourseRepository courseRepository;
    @Mock SectionRepository sectionRepository;
    @Mock UserRepository userRepository;
    @Mock VideoAssetRepository videoAssetRepository;
    @Mock VideoProgressRepository videoProgressRepository;
    @Mock EmployeeScheduleRepository scheduleRepository;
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
        // The employee's program starts on the date the test's course was built with.
        lenient().when(scheduleRepository.findById(user.getId())).thenReturn(Optional.of(EmployeeSchedule.builder()
                .userId(user.getId()).programStartDate(course.getDefaultStartDate()).build()));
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

    @Test
    void finishedLessonReplaysWhenRewatchIsAllowed() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.findByUserAndSection(user, s1))
                .thenReturn(Optional.of(Fixtures.completedVideo(user, s1, null)));
        when(platformSettingsService.allowRewatchCompleted()).thenReturn(true);

        assertThat(videoService.playback(user.getId(), "c", 1).completed()).isTrue();
    }

    @Test
    void finishedLessonIsForbiddenWhenRewatchIsOff() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.findByUserAndSection(user, s1))
                .thenReturn(Optional.of(Fixtures.completedVideo(user, s1, null)));
        when(quizRepository.findBySection(s1)).thenReturn(Optional.empty());
        when(platformSettingsService.allowRewatchCompleted()).thenReturn(false);

        assertThatThrownBy(() -> videoService.playback(user.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Rewatching finished lessons is turned off");
    }

    @Test
    void watchedLessonWithQuizStillToPassReplaysWhenRewatchIsOff() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.findByUserAndSection(user, s1))
                .thenReturn(Optional.of(Fixtures.completedVideo(user, s1, null)));
        Quiz quiz = Fixtures.quiz(course, s1, "Q", 60, QuizQuestionType.single, List.of(Fixtures.option("A", true)));
        when(quizRepository.findBySection(s1)).thenReturn(Optional.of(quiz));
        when(quizAttemptRepository.findByUserAndQuizOrderByAttemptNumberAsc(user, quiz))
                .thenReturn(List.of(Fixtures.attempt(user, quiz, 1, 20, false)));
        when(platformSettingsService.allowRewatchCompleted()).thenReturn(false);

        // Failed the quiz: the video stays open so they can study it before trying again.
        assertThat(videoService.playback(user.getId(), "c", 1).completed()).isTrue();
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
        verifyNoInteractions(videoProgressRepository, scheduleRepository, quizAttemptRepository, reviewProgressRepository);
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
        verifyNoInteractions(videoProgressRepository, scheduleRepository, quizAttemptRepository);
    }

    private ReviewProgress reviewed(Section section) {
        ReviewProgress rp = ReviewProgress.builder().user(hr).section(section).build();
        rp.setFurthestPositionSeconds(BigDecimal.valueOf(600));
        rp.setCompletedAt(java.time.Instant.now());
        return rp;
    }

    @Test
    void hrReviewsAFinishedLessonAgainWhenRewatchIsAllowed() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(userRepository.getReferenceById(hr.getId())).thenReturn(hr);
        when(reviewProgressRepository.findByUserAndSection(hr, s1)).thenReturn(Optional.of(reviewed(s1)));
        when(platformSettingsService.hrAllowRewatchReviewed()).thenReturn(true);

        ReviewGrant grant = videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 1);

        assertThat(grant.furthestPositionSeconds()).isEqualByComparingTo("600");
    }

    @Test
    void hrCannotReviewAFinishedLessonAgainWhenRewatchIsOff() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(userRepository.getReferenceById(hr.getId())).thenReturn(hr);
        when(reviewProgressRepository.findByUserAndSection(hr, s1)).thenReturn(Optional.of(reviewed(s1)));
        when(platformSettingsService.hrAllowRewatchReviewed()).thenReturn(false);

        assertThatThrownBy(() -> videoService.review(Role.HR, acme.getId(), hr.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Reviewing a lesson again is turned off");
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
