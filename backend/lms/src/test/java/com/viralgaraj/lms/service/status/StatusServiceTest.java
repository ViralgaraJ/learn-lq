package com.viralgaraj.lms.service.status;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.StatusNotice;
import com.viralgaraj.lms.dto.StatusDtos.AddUpdateRequest;
import com.viralgaraj.lms.dto.StatusDtos.CreateNoticeRequest;
import com.viralgaraj.lms.dto.StatusDtos.PublicStatus;
import com.viralgaraj.lms.dto.StatusDtos.State;
import com.viralgaraj.lms.repository.StatusNoticeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataAccessResourceFailureException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StatusServiceTest {

    private static final ZoneId ZONE = ZoneOffset.UTC;
    private static final Instant NOW = Instant.parse("2026-12-24T12:00:00Z");

    @Mock StatusNoticeRepository notices;
    @Mock UptimeStore store;
    StatusService service;

    @BeforeEach
    void setUp() {
        service = new StatusService(notices, store, Clock.fixed(NOW, ZoneOffset.UTC), ZONE);
        lenient().when(notices.findRelevantSince(any())).thenReturn(List.of());
        lenient().when(notices.save(any())).thenAnswer(inv -> inv.getArgument(0));
        // Not checked unless a test says otherwise (a Boolean mock would answer false).
        lenient().when(store.latestStorageOk(any())).thenReturn(null);
    }

    private static StatusNotice incident(StatusNotice.Impact impact, Instant resolvedAt) {
        return StatusNotice.builder().id(UUID.randomUUID()).kind(StatusNotice.Kind.INCIDENT).impact(impact)
                .title("Videos not loading").message("Looking into it").startsAt(NOW.minus(Duration.ofHours(1)))
                .resolvedAt(resolvedAt).createdAt(NOW.minus(Duration.ofHours(1))).updatedAt(NOW).build();
    }

    private static StatusNotice maintenance(Instant createdAt, Instant start, Instant end) {
        return StatusNotice.builder().id(UUID.randomUUID()).kind(StatusNotice.Kind.MAINTENANCE)
                .title("Database upgrade").message("Short break").startsAt(start).endsAt(end)
                .createdAt(createdAt).updatedAt(createdAt).build();
    }

    @Test
    void allOperationalWithoutNoticesOrData() {
        PublicStatus s = service.publicStatus();

        assertThat(s.overall()).isEqualTo(State.OPERATIONAL);
        assertThat(s.components()).extracting(c -> c.name()).containsExactly("Website and sign-in", "Database");
        assertThat(s.uptime().last30Days()).isNull();
        assertThat(s.uptime().target()).isEqualTo(99.5);
        assertThat(s.uptime().days()).hasSize(90);
    }

    @Test
    void anOpenOutageIncidentMakesTheWholeServiceDown() {
        StatusNotice open = incident(StatusNotice.Impact.OUTAGE, null);
        StatusNotice fixed = incident(StatusNotice.Impact.DEGRADED, NOW.minus(Duration.ofMinutes(5)));
        when(notices.findRelevantSince(any())).thenReturn(List.of(open, fixed));

        PublicStatus s = service.publicStatus();

        assertThat(s.overall()).isEqualTo(State.OUTAGE);
        assertThat(s.active()).extracting(n -> n.id()).containsExactly(open.getId());
        assertThat(s.recent()).extracting(n -> n.id()).containsExactly(fixed.getId());
    }

    @Test
    void maintenanceUnderWayShowsAsMaintenanceAndFutureOnesAsUpcoming() {
        StatusNotice now = maintenance(NOW.minus(Duration.ofDays(3)), NOW.minus(Duration.ofMinutes(10)), NOW.plus(Duration.ofMinutes(50)));
        StatusNotice later = maintenance(NOW, NOW.plus(Duration.ofDays(3)), NOW.plus(Duration.ofDays(3).plusHours(1)));
        when(notices.findRelevantSince(any())).thenReturn(List.of(later, now));

        PublicStatus s = service.publicStatus();

        assertThat(s.overall()).isEqualTo(State.MAINTENANCE);
        assertThat(s.active()).extracting(n -> n.id()).containsExactly(now.getId());
        assertThat(s.upcoming()).extracting(n -> n.id()).containsExactly(later.getId());
    }

    @Test
    void videoStorageFailingDegradesTheService() {
        when(store.latestStorageOk(any())).thenReturn(false);

        PublicStatus s = service.publicStatus();

        assertThat(s.components()).extracting(c -> c.name() + "=" + c.status())
                .contains("Video playback=OUTAGE", "Database=OPERATIONAL");
        assertThat(s.overall()).isEqualTo(State.DEGRADED);
    }

    @Test
    void aDatabaseFailureShowsAnOutage() {
        when(notices.findRelevantSince(any())).thenThrow(new DataAccessResourceFailureException("down"));

        PublicStatus s = service.publicStatus();

        assertThat(s.overall()).isEqualTo(State.OUTAGE);
        assertThat(s.components()).extracting(c -> c.name() + "=" + c.status()).contains("Database=OUTAGE");
        assertThat(s.uptime().last30Days()).isNull();
    }

    @Test
    void onlyMaintenanceAnnouncedTwoDaysAheadIsLeftOutOfUptime() {
        LocalDate today = LocalDate.of(2026, 12, 24);
        Instant start = today.atStartOfDay(ZONE).toInstant();
        // Monitored since midnight; down for one hour (02:00–03:00) during maintenance.
        when(store.firstSample()).thenReturn(start);
        when(store.samplesPerDay(any(), any(), any())).thenReturn(Map.of(today, 720L - 60));
        Instant mStart = start.plus(Duration.ofHours(2));
        StatusNotice announcedEarly = maintenance(mStart.minus(Duration.ofDays(3)), mStart, mStart.plus(Duration.ofHours(1)));
        when(notices.findRelevantSince(any())).thenReturn(List.of(announcedEarly));

        assertThat(service.publicStatus().uptime().last30Days()).isEqualTo(100.0);

        StatusNotice announcedLate = maintenance(mStart.minus(Duration.ofHours(2)), mStart, mStart.plus(Duration.ofHours(1)));
        when(notices.findRelevantSince(any())).thenReturn(List.of(announcedLate));
        service.evictCache();

        assertThat(service.publicStatus().uptime().last30Days()).isEqualTo(91.667); // 660 of 720 minutes
    }

    @Test
    void thePublicStatusIsCachedBrieflyAndRefreshedAfterAChange() {
        service.publicStatus();
        service.publicStatus();
        verify(notices, times(1)).findRelevantSince(any());

        service.create(new CreateNoticeRequest(StatusNotice.Kind.INCIDENT, StatusNotice.Impact.DEGRADED,
                "Slow pages", "Looking into it", null, null), UUID.randomUUID());
        service.publicStatus();
        verify(notices, times(2)).findRelevantSince(any());
    }

    @Test
    void anIncidentNeedsAnImpactAndStartsNowByDefault() {
        assertThatThrownBy(() -> service.create(new CreateNoticeRequest(StatusNotice.Kind.INCIDENT, null,
                "Slow", "Looking", null, null), null)).isInstanceOf(BadRequestException.class);

        var created = service.create(new CreateNoticeRequest(StatusNotice.Kind.INCIDENT, StatusNotice.Impact.OUTAGE,
                "  Site down  ", " Looking into it ", null, null), null);
        assertThat(created.title()).isEqualTo("Site down");
        assertThat(created.message()).isEqualTo("Looking into it");
        assertThat(created.startsAt()).isEqualTo(NOW);
        assertThat(created.impact()).isEqualTo(StatusNotice.Impact.OUTAGE);
    }

    @Test
    void maintenanceNeedsAStartBeforeItsEndAndHasNoImpact() {
        assertThatThrownBy(() -> service.create(new CreateNoticeRequest(StatusNotice.Kind.MAINTENANCE, null,
                "Upgrade", "Short break", NOW.plus(Duration.ofDays(3)), null), null))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.create(new CreateNoticeRequest(StatusNotice.Kind.MAINTENANCE, null,
                "Upgrade", "Short break", NOW.plus(Duration.ofDays(3)), NOW.plus(Duration.ofDays(2))), null))
                .isInstanceOf(BadRequestException.class);

        var created = service.create(new CreateNoticeRequest(StatusNotice.Kind.MAINTENANCE, StatusNotice.Impact.OUTAGE,
                "Upgrade", "Short break", NOW.plus(Duration.ofDays(3)), NOW.plus(Duration.ofDays(3).plusHours(1))), null);
        assertThat(created.impact()).isNull();
        assertThat(created.excludedFromSla()).isTrue();
    }

    @Test
    void resolvingAnIncidentClosesItAndNoFurtherUpdatesAreTaken() {
        StatusNotice open = incident(StatusNotice.Impact.OUTAGE, null);
        when(notices.findById(open.getId())).thenReturn(Optional.of(open));

        var out = service.addUpdate(open.getId(), new AddUpdateRequest("Fixed: a disk filled up", true));

        assertThat(out.endedAt()).isEqualTo(NOW);
        assertThat(out.updates()).extracting(u -> u.message() + "/" + u.resolved()).containsExactly("Fixed: a disk filled up/true");
        assertThatThrownBy(() -> service.addUpdate(open.getId(), new AddUpdateRequest("More", false)))
                .isInstanceOf(BadRequestException.class);
    }
}
