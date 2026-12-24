package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.domain.BroadcastRevision;
import com.viralgaraj.lms.domain.enums.AuditAction;
import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.repository.BroadcastRepository;
import com.viralgaraj.lms.repository.BroadcastRevisionRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock BroadcastRepository broadcastRepository;
    @Mock BroadcastRevisionRepository revisionRepository;
    @Mock UserRepository userRepository;
    @Mock CompanyService companyService;
    @Mock EmailService emailService;
    @Mock BroadcastMailer broadcastMailer;
    @Mock AuditService auditService;
    @InjectMocks NotificationService notificationService;

    private final Company acme = Fixtures.company("Acme");

    @AfterEach
    void clear() {
        TestSecurity.clear();
    }

    private Broadcast saved(Broadcast b) {
        b.setId(UUID.randomUUID());
        b.setSentAt(Instant.now());
        return b;
    }

    @Test
    void adminListsAllBroadcasts() {
        TestSecurity.asAdmin();
        when(broadcastRepository.findAllByOrderBySentAtDesc()).thenReturn(List.of());
        notificationService.listBroadcasts(null);
        verify(broadcastRepository).findAllByOrderBySentAtDesc();
    }

    @Test
    void employeesOnlySeeBroadcastsMeantForThem() {
        TestSecurity.asEmployee(UUID.randomUUID(), acme.getId());
        Broadcast all = saved(Broadcast.builder().title("All").message("m").audience(Audience.all).build());
        Broadcast emp = saved(Broadcast.builder().title("Emp").message("m").audience(Audience.employees).build());
        Broadcast hr = saved(Broadcast.builder().title("HR").message("m").audience(Audience.hr).build());
        Broadcast admins = saved(Broadcast.builder().title("Admins").message("m").audience(Audience.admins).build());
        when(broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(acme.getId()))
                .thenReturn(List.of(all, emp, hr, admins));

        assertThat(notificationService.listBroadcasts(null)).extracting(BroadcastResponse::title).containsExactly("All", "Emp");

        TestSecurity.asHr(acme.getId());
        assertThat(notificationService.listBroadcasts(null)).extracting(BroadcastResponse::title).containsExactly("All", "HR");
    }

    @Test
    void newUserSeesOnlyLaterBroadcastsAndAWelcomeDatedTheDayTheyJoined() {
        Instant joined = Instant.parse("2026-10-01T09:00:00Z");
        com.viralgaraj.lms.domain.User sandaru = Fixtures.employee(acme, "Sandaru Wagachchi");
        sandaru.setCreatedAt(joined);
        TestSecurity.asEmployee(sandaru.getId(), acme.getId());
        when(userRepository.findById(sandaru.getId())).thenReturn(java.util.Optional.of(sandaru));
        Broadcast later = Broadcast.builder().id(UUID.randomUUID()).title("Later").message("m")
                .audience(Audience.all).sentAt(joined.plusSeconds(3600)).build();
        Broadcast sameMoment = Broadcast.builder().id(UUID.randomUUID()).title("Same moment").message("m")
                .audience(Audience.employees).sentAt(joined).build();
        Broadcast before = Broadcast.builder().id(UUID.randomUUID()).title("Before").message("m")
                .audience(Audience.all).sentAt(joined.minusSeconds(60)).build();
        when(broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(acme.getId()))
                .thenReturn(List.of(later, sameMoment, before));

        List<BroadcastResponse> out = notificationService.listBroadcasts(null);

        assertThat(out).extracting(BroadcastResponse::title)
                .containsExactly("Later", "Same moment", "Welcome to Spaize Trans, Sandaru!");
        assertThat(out.get(2)).satisfies(w -> {
            assertThat(w.id()).isEqualTo("welcome-" + sandaru.getId());
            assertThat(w.sentAt()).isEqualTo(joined);
            assertThat(w.audience()).isEqualTo(Audience.all);
        });
    }

    @Test
    void adminStillSeesBroadcastsSentBeforeTheyJoinedAndNoWelcome() {
        TestSecurity.asAdmin();
        Broadcast old = saved(Broadcast.builder().title("Old").message("m").audience(Audience.all).build());
        old.setSentAt(Instant.parse("2020-01-01T00:00:00Z"));
        when(broadcastRepository.findAllByOrderBySentAtDesc()).thenReturn(List.of(old));

        assertThat(notificationService.listBroadcasts(null)).extracting(BroadcastResponse::title).containsExactly("Old");
    }

    @Test
    void sentListShowsReachAndHowManyHaveSeenIt() {
        TestSecurity.asAdmin();
        Broadcast hr = saved(Broadcast.builder().company(acme).title("HR").message("m").audience(Audience.hr).build());
        when(broadcastRepository.findAllByOrderBySentAtDesc()).thenReturn(List.of(hr));
        when(userRepository.countByCompany_IdAndRoleAndStatus(acme.getId(),
                com.viralgaraj.lms.domain.enums.Role.HR, com.viralgaraj.lms.domain.enums.UserStatus.ACTIVE)).thenReturn(2L);
        when(broadcastRepository.seenCounts(List.of(hr.getId()))).thenReturn(List.<Object[]>of(new Object[]{hr.getId(), 1L}));

        List<BroadcastResponse> out = notificationService.listSent(null);

        assertThat(out).singleElement().satisfies(b -> {
            assertThat(b.recipients()).isEqualTo(2);
            assertThat(b.seenCount()).isEqualTo(1);
            assertThat(b.companyName()).isEqualTo(acme.getName());
            assertThat(b.canManage()).isTrue();
        });
    }

    /** S2: "Seen: X of N" uses the audience size at send time, not people added since. */
    @Test
    void sentListKeepsTheRecipientCountFromWhenItWasSent() {
        TestSecurity.asHr(acme.getId());
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(broadcastRepository.save(any())).thenAnswer(inv -> saved(inv.getArgument(0)));
        when(userRepository.countByCompany_IdAndRoleAndStatus(acme.getId(),
                com.viralgaraj.lms.domain.enums.Role.EMPLOYEE, com.viralgaraj.lms.domain.enums.UserStatus.ACTIVE))
                .thenReturn(1L, 2L); // one employee when sent, a second one added afterwards

        ArgumentCaptor<Broadcast> captor = ArgumentCaptor.forClass(Broadcast.class);
        notificationService.createBroadcast("Hi", "Body", Audience.employees, null, null);
        verify(broadcastRepository).save(captor.capture());
        Broadcast sent = captor.getValue();
        assertThat(sent.getRecipientCount()).isEqualTo(1);
        // A12: the HR Activity entry reads "to 1 person", not "to 1 people".
        verify(auditService).record(any(), any(), org.mockito.ArgumentMatchers.endsWith("to 1 person"), any());

        when(broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(acme.getId())).thenReturn(List.of(sent));
        when(broadcastRepository.seenCounts(List.of(sent.getId()))).thenReturn(List.<Object[]>of(new Object[]{sent.getId(), 1L}));

        assertThat(notificationService.listSent(null)).singleElement().satisfies(b -> {
            assertThat(b.recipients()).isEqualTo(1);
            assertThat(b.seenCount()).isEqualTo(1);
        });
    }

    @Test
    void hrSeesEveryAnnouncementSentToTheirCompanyWhoeverItIsFor() {
        // An HR announcement to employees used to vanish from HR's own view.
        TestSecurity.asHr(acme.getId());
        Broadcast toEmployees = saved(Broadcast.builder().company(acme).title("For staff").message("m")
                .audience(Audience.employees).build());
        Broadcast global = saved(Broadcast.builder().title("Platform").message("m").audience(Audience.all).build());
        when(broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(acme.getId()))
                .thenReturn(List.of(toEmployees, global));

        assertThat(notificationService.listSent(null)).extracting(BroadcastResponse::title).containsExactly("For staff");
    }

    @Test
    void anEditKeepsTheOldWordingMarksItEditedAndIsLogged() {
        TestSecurity.asHr(acme.getId());
        Broadcast b = saved(Broadcast.builder().company(acme).title("Old").message("old body").audience(Audience.employees).build());
        when(broadcastRepository.findById(b.getId())).thenReturn(java.util.Optional.of(b));

        BroadcastResponse out = notificationService.updateBroadcast(b.getId(), " New ", " body ", null);

        assertThat(out.title()).isEqualTo("New");
        assertThat(out.editedAt()).isNotNull();
        ArgumentCaptor<BroadcastRevision> rev = ArgumentCaptor.forClass(BroadcastRevision.class);
        verify(revisionRepository).save(rev.capture());
        assertThat(rev.getValue().getTitle()).isEqualTo("Old");
        assertThat(rev.getValue().getMessage()).isEqualTo("old body");
        verify(auditService).record(eq(AuditAction.BROADCAST_EDITED), any(), any(), any());
    }

    @Test
    void whoAnAnnouncementIsForCannotChangeAfterItIsSent() {
        TestSecurity.asAdmin();
        Broadcast b = saved(Broadcast.builder().title("Old").message("m").audience(Audience.all).build());
        when(broadcastRepository.findById(b.getId())).thenReturn(java.util.Optional.of(b));

        assertThatThrownBy(() -> notificationService.updateBroadcast(b.getId(), "New", "m", Audience.hr))
                .isInstanceOf(BadRequestException.class);
        assertThat(b.getAudience()).isEqualTo(Audience.all);
        verify(revisionRepository, never()).save(any());
    }

    @Test
    void hrCannotChangeAnotherCompanysOrAGlobalAnnouncement() {
        TestSecurity.asHr(acme.getId());
        Broadcast other = saved(Broadcast.builder().company(Fixtures.company("Beta")).title("B").message("m").audience(Audience.all).build());
        Broadcast global = saved(Broadcast.builder().title("G").message("m").audience(Audience.all).build());
        when(broadcastRepository.findById(other.getId())).thenReturn(java.util.Optional.of(other));
        when(broadcastRepository.findById(global.getId())).thenReturn(java.util.Optional.of(global));

        assertThatThrownBy(() -> notificationService.updateBroadcast(other.getId(), "X", "m", null))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
        assertThatThrownBy(() -> notificationService.withdrawBroadcast(global.getId()))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    }

    @Test
    void withdrawingHidesItFromReadersButKeepsIt() {
        TestSecurity.asHr(acme.getId());
        Broadcast b = saved(Broadcast.builder().company(acme).title("Oops").message("m").audience(Audience.all).build());
        when(broadcastRepository.findById(b.getId())).thenReturn(java.util.Optional.of(b));

        notificationService.withdrawBroadcast(b.getId());

        assertThat(b.isWithdrawn()).isTrue();
        verify(broadcastRepository, never()).delete(any());
        verify(auditService).record(eq(AuditAction.BROADCAST_WITHDRAWN), any(), any(), any());

        TestSecurity.asAdmin();
        when(broadcastRepository.findAllByOrderBySentAtDesc()).thenReturn(List.of(b));
        assertThat(notificationService.listBroadcasts(null)).isEmpty();
    }

    @Test
    void readsAreOnlyRecordedForAnnouncementsTheReaderCanSee() {
        UUID me = UUID.randomUUID();
        TestSecurity.asEmployee(me, acme.getId());
        Broadcast forStaff = saved(Broadcast.builder().company(acme).title("S").message("m").audience(Audience.employees).build());
        Broadcast forHr = saved(Broadcast.builder().company(acme).title("H").message("m").audience(Audience.hr).build());
        when(broadcastRepository.findAllById(List.of(forStaff.getId(), forHr.getId()))).thenReturn(List.of(forStaff, forHr));

        notificationService.markRead(List.of(forStaff.getId().toString(), forHr.getId().toString(), "welcome-x"));

        verify(broadcastRepository).markRead(forStaff.getId(), me);
        verify(broadcastRepository, never()).markRead(forHr.getId(), me);
    }

    @Test
    void emailedBroadcastRequiresConfiguredSmtp() {
        TestSecurity.asAdmin();
        when(emailService.isDeliveryEnabled()).thenReturn(false);
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                        notificationService.createBroadcast("T", "m", Audience.all, null, null, true))
                .isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
        verifyNoInteractions(broadcastRepository, broadcastMailer);
    }

    @Test
    void emailedBroadcastGoesToActiveRecipientsOfTheAudience() {
        TestSecurity.asAdmin();
        when(emailService.isDeliveryEnabled()).thenReturn(true);
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        var ann = Fixtures.employee(acme, "Ann");
        var bob = Fixtures.employee(acme, "Bob");
        when(userRepository.findByCompany_IdAndRoleAndStatus(acme.getId(),
                com.viralgaraj.lms.domain.enums.Role.EMPLOYEE, com.viralgaraj.lms.domain.enums.UserStatus.ACTIVE))
                .thenReturn(List.of(ann, bob));
        when(broadcastRepository.save(any())).thenAnswer(inv -> saved(inv.getArgument(0)));

        BroadcastResponse out = notificationService.createBroadcast("Hello", "Body", Audience.employees, null, acme.getId(), true);

        assertThat(out.emailRequested()).isTrue();
        verify(broadcastMailer).deliver(any(), org.mockito.ArgumentMatchers.eq("Hello"), org.mockito.ArgumentMatchers.eq("Body"),
                any(), org.mockito.ArgumentMatchers.eq(List.of(ann.getEmail(), bob.getEmail())));
    }

    @Test
    void emailedBroadcastRefusesHugeAudiences() {
        TestSecurity.asAdmin();
        when(emailService.isDeliveryEnabled()).thenReturn(true);
        List<com.viralgaraj.lms.domain.User> many = java.util.stream.IntStream.range(0, 201)
                .mapToObj(i -> Fixtures.employee(acme, "U" + i)).toList();
        when(userRepository.findByStatus(com.viralgaraj.lms.domain.enums.UserStatus.ACTIVE)).thenReturn(many);
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                        notificationService.createBroadcast("T", "m", Audience.all, null, null, true))
                .isInstanceOf(com.viralgaraj.lms.common.exception.BadRequestException.class);
    }

    @Test
    void hrListsOwnCompanyPlusGlobal() {
        TestSecurity.asHr(acme.getId());
        when(broadcastRepository.findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(acme.getId())).thenReturn(List.of());
        notificationService.listBroadcasts(null);
        verify(broadcastRepository).findByCompany_IdOrCompanyIsNullOrderBySentAtDesc(acme.getId());
    }

    @Test
    void hrCreatesBroadcastScopedToOwnCompany() {
        TestSecurity.asHr(acme.getId());
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(broadcastRepository.save(any())).thenAnswer(inv -> saved(inv.getArgument(0)));

        ArgumentCaptor<Broadcast> captor = ArgumentCaptor.forClass(Broadcast.class);
        BroadcastResponse out = notificationService.createBroadcast("Hi", "Body", Audience.employees, null, null);

        verify(broadcastRepository).save(captor.capture());
        assertThat(captor.getValue().getCompany()).isEqualTo(acme);
        assertThat(out.title()).isEqualTo("Hi");
    }

    @Test
    void adminGlobalBroadcastHasNullCompany() {
        TestSecurity.asAdmin();
        when(broadcastRepository.save(any())).thenAnswer(inv -> saved(inv.getArgument(0)));

        ArgumentCaptor<Broadcast> captor = ArgumentCaptor.forClass(Broadcast.class);
        notificationService.createBroadcast("All hands", "msg", Audience.all, null, null);

        verify(broadcastRepository).save(captor.capture());
        assertThat(captor.getValue().getCompany()).isNull();
        verifyNoInteractions(companyService);
    }

    @Test
    void adminCanTargetASpecificCompany() {
        TestSecurity.asAdmin();
        when(companyService.requireById(acme.getId())).thenReturn(acme);
        when(broadcastRepository.save(any())).thenAnswer(inv -> saved(inv.getArgument(0)));

        ArgumentCaptor<Broadcast> captor = ArgumentCaptor.forClass(Broadcast.class);
        notificationService.createBroadcast("Acme only", "msg", Audience.hr, null, acme.getId());

        verify(broadcastRepository).save(captor.capture());
        assertThat(captor.getValue().getCompany()).isEqualTo(acme);
    }
}
