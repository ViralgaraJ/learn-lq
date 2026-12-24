package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.SeriesFeedback;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.FeedbackStatus;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.dto.FeedbackDtos.FeedbackInput;
import com.viralgaraj.lms.dto.FeedbackDtos.MyFeedback;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.SeriesFeedbackRepository;
import com.viralgaraj.lms.repository.UserRepository;
import com.viralgaraj.lms.service.ProgressCalculationService.CourseProgressView;
import com.viralgaraj.lms.service.ProgressCalculationService.EmployeeSummaryView;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class FeedbackServiceTest {

    @Mock SeriesFeedbackRepository feedbackRepository;
    @Mock CourseRepository courseRepository;
    @Mock UserRepository userRepository;
    @Mock ProgressCalculationService progressCalculationService;
    @Mock EmailService emailService;
    @InjectMocks FeedbackService service;

    Company acme;
    User sarah;
    User admin;
    Course course;

    private static final FeedbackInput INPUT = new FeedbackInput(4, 5, 4, null, true, "  Really useful series.  ");

    @BeforeEach
    void setUp() {
        acme = Fixtures.company("Acme");
        sarah = Fixtures.employee(acme, "Sarah Johnson");
        admin = Fixtures.user(acme, Role.ADMIN, "Root Admin");
        course = Fixtures.course("self-awareness", 1, LocalDate.now(), 4);
        when(userRepository.findById(sarah.getId())).thenReturn(Optional.of(sarah));
        when(userRepository.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(courseRepository.findBySlug("self-awareness")).thenReturn(Optional.of(course));
        when(feedbackRepository.save(any())).thenAnswer(inv -> {
            SeriesFeedback f = inv.getArgument(0);
            if (f.getId() == null) {
                f.setId(UUID.randomUUID());
            }
            return f;
        });
        when(emailService.frontendUrl()).thenReturn("https://app.example");
    }

    private void progress(int completed, int total) {
        CourseProgressView view = new CourseProgressView("self-awareness", "Self", "P1", completed, total,
                total == 0 ? 0 : completed * 100 / total, 0, completed == total ? "complete" : "on-pace");
        when(progressCalculationService.summarize(eq(sarah), anyList(), any(LocalDate.class)))
                .thenReturn(new EmployeeSummaryView(sarah, List.of(view), 0, 0, "on-pace"));
    }

    private SeriesFeedback existing() {
        SeriesFeedback f = SeriesFeedback.builder().id(UUID.randomUUID()).course(course).user(sarah).company(acme)
                .rating(3).comment("It was fine overall.").status(FeedbackStatus.REVIEWED)
                .reviewedAt(Instant.now()).reviewedBy(admin).build();
        when(feedbackRepository.findByCourse_IdAndUser_Id(course.getId(), sarah.getId())).thenReturn(Optional.of(f));
        when(feedbackRepository.findById(f.getId())).thenReturn(Optional.of(f));
        return f;
    }

    @Test
    void feedbackNeedsEveryLessonFinished() {
        progress(3, 4);
        assertThat(service.state(sarah.getId(), "self-awareness").eligible()).isFalse();
        assertThatThrownBy(() -> service.submit(sarah.getId(), "self-awareness", INPUT))
                .isInstanceOf(BadRequestException.class);
        verify(feedbackRepository, never()).save(any());
    }

    @Test
    void aSeriesOutsideTheEmployeesCurriculumIsNotFound() {
        when(progressCalculationService.summarize(eq(sarah), anyList(), any(LocalDate.class)))
                .thenReturn(new EmployeeSummaryView(sarah, List.of(), 0, 0, "on-pace"));
        assertThatThrownBy(() -> service.state(sarah.getId(), "self-awareness"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void finishingTheSeriesLetsTheEmployeeSendFeedback() {
        progress(4, 4);
        when(feedbackRepository.findByCourse_IdAndUser_Id(course.getId(), sarah.getId())).thenReturn(Optional.empty());

        MyFeedback out = service.submit(sarah.getId(), "self-awareness", INPUT);

        assertThat(out.status()).isEqualTo("NEW");
        assertThat(out.comment()).isEqualTo("Really useful series.");
        assertThat(out.ratings().overall()).isEqualTo(4);
        assertThat(out.ratings().relevance()).isNull();
        assertThat(out.editable()).isTrue();
        assertThat(out.editedAt()).isNull();
    }

    @Test
    void editingPutsReviewedFeedbackBackInTheNewQueue() {
        progress(4, 4);
        SeriesFeedback f = existing();

        MyFeedback out = service.submit(sarah.getId(), "self-awareness", INPUT);

        assertThat(out.status()).isEqualTo("NEW");
        assertThat(out.editedAt()).isNotNull();
        assertThat(f.getReviewedAt()).isNull();
        assertThat(f.getRating()).isEqualTo(4);
    }

    @Test
    void feedbackCantChangeAfterAnAdminReplied() {
        progress(4, 4);
        SeriesFeedback f = existing();
        f.setReply("Thanks!");

        assertThatThrownBy(() -> service.submit(sarah.getId(), "self-awareness", INPUT))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void theFirstReplyEmailsTheEmployeeAndShowsAsUnread() {
        SeriesFeedback f = existing();

        var out = service.reply(f.getId(), admin.getId(), "  Thank you, we'll add more examples.  ");

        assertThat(out.status()).isEqualTo("REPLIED");
        assertThat(out.reply()).isEqualTo("Thank you, we'll add more examples.");
        assertThat(out.repliedByName()).isEqualTo("Root Admin");
        assertThat(f.getReplySeenAt()).isNull();
        verify(emailService).queue(eq(sarah.getEmail()), contains("self-awareness title"), contains("add more examples"), eq("feedback reply"));
        assertThat(MyFeedback.from(f).replyUnread()).isTrue();
        assertThat(MyFeedback.from(f).editable()).isFalse();
    }

    @Test
    void editingAReplyMarksItUnreadWithoutEmailingAgain() {
        SeriesFeedback f = existing();
        f.setReply("First");
        f.setReplySeenAt(Instant.now());
        f.setStatus(FeedbackStatus.REPLIED);

        service.reply(f.getId(), admin.getId(), "Updated reply");

        assertThat(f.getReply()).isEqualTo("Updated reply");
        assertThat(f.getReplySeenAt()).isNull();
        verify(emailService, never()).queue(any(), any(), any(), any());
    }

    @Test
    void reviewingOnlyMovesNewFeedback() {
        SeriesFeedback f = existing();
        f.setStatus(FeedbackStatus.NEW);
        f.setReviewedAt(null);

        assertThat(service.markReviewed(f.getId(), admin.getId()).status()).isEqualTo("REVIEWED");
        assertThat(f.getReviewedBy()).isEqualTo(admin);
        assertThat(service.markNew(f.getId()).status()).isEqualTo("NEW");

        f.setStatus(FeedbackStatus.REPLIED);
        assertThat(service.markReviewed(f.getId(), admin.getId()).status()).isEqualTo("REPLIED");
        assertThat(service.markNew(f.getId()).status()).isEqualTo("REPLIED");
    }

    @Test
    void anEmptyReplyIsRejected() {
        SeriesFeedback f = existing();
        assertThatThrownBy(() -> service.reply(f.getId(), admin.getId(), "   ")).isInstanceOf(BadRequestException.class);
    }

    @Test
    void aCompanySummaryOnlyCountsThatCompanysFeedback() {
        UUID acmeId = acme.getId();
        when(feedbackRepository.countByStatusForCompany(acmeId))
                .thenReturn(List.<Object[]>of(new Object[]{FeedbackStatus.NEW, 2L}, new Object[]{FeedbackStatus.REPLIED, 1L}));
        when(feedbackRepository.ratingDistributionForCompany(acmeId)).thenReturn(List.<Object[]>of(new Object[]{4, 3L}));
        when(feedbackRepository.overallForCompany(acmeId)).thenReturn(List.<Object[]>of(new Object[]{4.0, 2L, 3L}));
        when(feedbackRepository.statsByCourseForCompany(acmeId)).thenReturn(List.of());
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(course));

        var summary = service.summary(acmeId);

        assertThat(summary.total()).isEqualTo(3);
        assertThat(summary.newCount()).isEqualTo(2);
        assertThat(summary.recommendPercent()).isEqualTo(67);
        verify(feedbackRepository, never()).countByStatusAll();
        verify(feedbackRepository, never()).overall();
    }

    @Test
    void hrSeriesFilterListsPublishedSeriesNotDrafts() {
        UUID acmeId = acme.getId();
        Course draft = Fixtures.course("draft-series", 2, LocalDate.now(), 3);
        draft.setPublished(false);
        Course retired = Fixtures.course("retired-series", 3, LocalDate.now(), 3);
        retired.setPublished(false);
        when(feedbackRepository.countByStatusForCompany(acmeId)).thenReturn(List.of());
        when(feedbackRepository.ratingDistributionForCompany(acmeId)).thenReturn(List.of());
        when(feedbackRepository.overallForCompany(acmeId)).thenReturn(List.of());
        when(feedbackRepository.statsByCourseForCompany(acmeId))
                .thenReturn(List.<Object[]>of(new Object[]{retired.getId(), 2L, 4.5, 1L}));
        when(feedbackRepository.statsByCourse()).thenReturn(List.of());
        when(feedbackRepository.countByStatusAll()).thenReturn(List.of());
        when(feedbackRepository.ratingDistribution()).thenReturn(List.of());
        when(feedbackRepository.overall()).thenReturn(List.of());
        when(courseRepository.findAllByOrderByPhaseAsc()).thenReturn(List.of(course, draft, retired));

        assertThat(service.summary(acmeId).series()).extracting(s -> s.slug())
                .containsExactly("self-awareness", "retired-series");
        // Admins still filter by every series, drafts included.
        assertThat(service.summary(null).series()).hasSize(3);
    }
}
