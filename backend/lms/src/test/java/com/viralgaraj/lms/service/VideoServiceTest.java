package com.viralgaraj.lms.service;

import com.viralgaraj.lms.CatalogStubs;
import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmployeeSchedule;
import com.viralgaraj.lms.domain.Quiz;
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
import com.viralgaraj.lms.repository.SectionRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.repository.VideoAssetRepository;
import com.viralgaraj.lms.domain.VideoProgress;
import com.viralgaraj.lms.repository.VideoProgressRepository;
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
    @InjectMocks VideoService videoService;

    private final Company acme = Fixtures.company("Acme");
    private final User user = Fixtures.employee(acme, "Al Ice");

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
    void playbackResumesWhereTheLearnerStopped() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.of(VideoProgress.builder()
                .user(user).section(s1).furthestPositionSeconds(new BigDecimal("40"))
                .lastPositionSeconds(new BigDecimal("25")).build()));

        assertThat(videoService.playback(user.getId(), "c", 1).lastPositionSeconds()).isEqualByComparingTo("25");
    }

    @Test
    void playbackNeverResumesPastWhatWasWatched() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        baseStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.of(readyAsset(s1)));
        when(videoProgressRepository.findByUserAndSection(user, s1)).thenReturn(Optional.of(VideoProgress.builder()
                .user(user).section(s1).furthestPositionSeconds(new BigDecimal("30"))
                .lastPositionSeconds(new BigDecimal("90")).build()));

        assertThat(videoService.playback(user.getId(), "c", 1).lastPositionSeconds()).isEqualByComparingTo("30");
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

        ReviewGrant grant = videoService.review(Role.ADMIN, null, "c", 3);

        assertThat(grant.canSeek()).isTrue();
        assertThat(grant.manifestUrl()).contains("/master.m3u8");
        verifyNoInteractions(videoProgressRepository, scheduleRepository, quizAttemptRepository);
    }

    @Test
    void hrReviewsOwnCurriculumWithoutSeek() {
        Course course = courseStarting(LocalDate.now().plusDays(10));
        Section s2 = course.getSections().get(1);
        reviewStubs(course, 2, s2);
        when(videoAssetRepository.findBySection(s2)).thenReturn(Optional.of(readyAsset(s2)));

        ReviewGrant grant = videoService.review(Role.HR, acme.getId(), "c", 2);

        assertThat(grant.canSeek()).isFalse();
        verifyNoInteractions(videoProgressRepository, scheduleRepository, quizAttemptRepository);
    }

    @Test
    void hrCannotReviewLessonOutsideTheirCurriculum() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(companyCatalogService.effectiveIndex(course, s1, acme.getId())).thenReturn(-1);

        assertThatThrownBy(() -> videoService.review(Role.HR, acme.getId(), "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("curriculum");
    }

    @Test
    void hrWithoutCompanyCannotReview() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);

        assertThatThrownBy(() -> videoService.review(Role.HR, null, "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("curriculum");
    }

    @Test
    void reviewWithoutReadyVideoReturnsNotFound() {
        Course course = courseStarting(LocalDate.now().minusDays(30));
        Section s1 = course.getSections().get(0);
        reviewStubs(course, 1, s1);
        when(videoAssetRepository.findBySection(s1)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> videoService.review(Role.ADMIN, null, "c", 1))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("No video");
    }
}
