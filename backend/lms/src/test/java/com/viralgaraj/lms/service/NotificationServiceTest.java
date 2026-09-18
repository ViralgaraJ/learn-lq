package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.TestSecurity;
import com.viralgaraj.lms.domain.Broadcast;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.enums.Audience;
import com.viralgaraj.lms.dto.BroadcastDtos.BroadcastResponse;
import com.viralgaraj.lms.repository.BroadcastRepository;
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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock BroadcastRepository broadcastRepository;
    @Mock UserRepository userRepository;
    @Mock CompanyService companyService;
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
