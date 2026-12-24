package com.viralgaraj.lms.service.status;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.StatusNotice;
import com.viralgaraj.lms.domain.StatusNoticeUpdate;
import com.viralgaraj.lms.dto.StatusDtos.AddUpdateRequest;
import com.viralgaraj.lms.dto.StatusDtos.Component;
import com.viralgaraj.lms.dto.StatusDtos.CreateNoticeRequest;
import com.viralgaraj.lms.dto.StatusDtos.Day;
import com.viralgaraj.lms.dto.StatusDtos.Notice;
import com.viralgaraj.lms.dto.StatusDtos.NoticeUpdate;
import com.viralgaraj.lms.dto.StatusDtos.PublicStatus;
import com.viralgaraj.lms.dto.StatusDtos.State;
import com.viralgaraj.lms.dto.StatusDtos.Uptime;
import com.viralgaraj.lms.repository.StatusNoticeRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * The public status page (live state, 90 days of uptime, incidents and maintenance) and the
 * admin side that posts notices. The public view is cached for 30 seconds: it is open to
 * anyone, and the dashboards' banner reads it too.
 */
@Slf4j
@Service
public class StatusService {

    /** The monthly uptime the SLA promises, in percent. */
    public static final double UPTIME_TARGET = 99.5;
    static final int DAYS = 90;
    static final Duration CACHE_FOR = Duration.ofSeconds(30);
    static final Duration RECENT = Duration.ofDays(14);
    static final Duration STORAGE_SAMPLE_MAX_AGE = Duration.ofMinutes(10);

    private final StatusNoticeRepository notices;
    private final UptimeStore store;
    private final Clock clock;
    private final ZoneId zone;

    private volatile PublicStatus cached;
    private volatile Instant cachedAt;

    @Autowired
    public StatusService(StatusNoticeRepository notices, UptimeStore store) {
        // The JVM default zone is the business zone (set at startup, see LmsApplication).
        this(notices, store, Clock.systemUTC(), ZoneId.systemDefault());
    }

    StatusService(StatusNoticeRepository notices, UptimeStore store, Clock clock, ZoneId zone) {
        this.notices = notices;
        this.store = store;
        this.clock = clock;
        this.zone = zone;
    }

    @Transactional(readOnly = true)
    public PublicStatus publicStatus() {
        Instant now = clock.instant();
        PublicStatus hit = cached;
        if (hit != null && cachedAt != null && now.isBefore(cachedAt.plus(CACHE_FOR))) {
            return hit;
        }
        PublicStatus fresh = build(now);
        cached = fresh;
        cachedAt = now;
        return fresh;
    }

    void evictCache() {
        cached = null;
        cachedAt = null;
    }

    private PublicStatus build(Instant now) {
        List<StatusNotice> all;
        UptimeCalculator.Result result;
        Instant since;
        Boolean storageOk;
        try {
            all = notices.findRelevantSince(now.minus(Duration.ofDays(DAYS + 1L)));
            since = store.firstSample();
            Instant end = now.truncatedTo(ChronoUnit.MINUTES);
            LocalDate today = LocalDate.ofInstant(now, zone);
            Instant from = today.minusDays(DAYS - 1L).atStartOfDay(zone).toInstant();
            List<UptimeCalculator.Window> excluded = all.stream().filter(StatusNotice::isExcludedFromSla)
                    .map(n -> new UptimeCalculator.Window(n.getStartsAt(), endOrNow(n, now)))
                    .toList();
            result = UptimeCalculator.compute(today, DAYS, zone, since, end,
                    since == null ? java.util.Map.of() : store.samplesPerDay(from, end, zone),
                    excluded, store::samplesBetween);
            storageOk = store.latestStorageOk(now.minus(STORAGE_SAMPLE_MAX_AGE));
        } catch (DataAccessException ex) {
            log.warn("Status page: database unavailable: {}", ex.getMessage());
            List<Component> components = List.of(new Component("Website and sign-in", State.OPERATIONAL),
                    new Component("Database", State.OUTAGE));
            return new PublicStatus(State.OUTAGE, now, components, new Uptime(UPTIME_TARGET, null, null, null, List.of()),
                    List.of(), List.of(), List.of());
        }

        List<Component> components = new ArrayList<>();
        components.add(new Component("Website and sign-in", State.OPERATIONAL));
        components.add(new Component("Database", State.OPERATIONAL));
        if (storageOk != null) {
            components.add(new Component("Video playback", storageOk ? State.OPERATIONAL : State.OUTAGE));
        }

        List<Notice> active = all.stream().filter(n -> n.isActive(now)).sorted(Comparator.comparing(StatusNotice::getStartsAt).reversed())
                .map(n -> toView(n, now)).toList();
        List<Notice> upcoming = all.stream().filter(n -> n.isUpcoming(now)).sorted(Comparator.comparing(StatusNotice::getStartsAt))
                .map(n -> toView(n, now)).toList();
        List<Notice> recent = all.stream()
                .filter(n -> {
                    Instant ended = n.endedAt(now);
                    return ended != null && !ended.isBefore(now.minus(RECENT)) && !n.getStartsAt().isAfter(now);
                })
                .sorted(Comparator.comparing((StatusNotice n) -> n.endedAt(now)).reversed())
                .limit(10).map(n -> toView(n, now)).toList();

        State overall = components.stream().map(c -> c.status() == State.OUTAGE ? State.DEGRADED : c.status())
                .reduce(State.OPERATIONAL, StatusService::worse);
        for (Notice n : active) {
            State s = n.kind() == StatusNotice.Kind.MAINTENANCE ? State.MAINTENANCE
                    : n.impact() == StatusNotice.Impact.OUTAGE ? State.OUTAGE : State.DEGRADED;
            overall = worse(overall, s);
        }

        List<UptimeCalculator.Day> days = result.days();
        List<UptimeCalculator.Day> last30 = days.subList(Math.max(0, days.size() - 30), days.size());
        Uptime uptime = new Uptime(UPTIME_TARGET, percent(last30), result.percent(), since,
                days.stream().map(d -> new Day(d.date(), d.percent(), d.downMinutes())).toList());
        return new PublicStatus(overall, now, components, uptime, active, upcoming, recent);
    }

    /** Admin: every notice of the last 90 days and any still open, newest first. */
    @Transactional(readOnly = true)
    public List<Notice> list() {
        Instant now = clock.instant();
        return notices.findRelevantSince(now.minus(Duration.ofDays(DAYS))).stream().map(n -> toView(n, now)).toList();
    }

    @Transactional
    public Notice create(CreateNoticeRequest req, UUID createdBy) {
        Instant now = clock.instant();
        StatusNotice.Impact impact = req.impact();
        Instant startsAt = req.startsAt();
        Instant endsAt = req.endsAt();
        if (req.kind() == StatusNotice.Kind.INCIDENT) {
            if (impact == null) {
                throw new BadRequestException("Choose how bad the incident is: degraded or outage.");
            }
            if (startsAt == null || startsAt.isAfter(now)) {
                startsAt = now;
            }
            endsAt = null;
        } else {
            impact = null;
            if (startsAt == null || endsAt == null) {
                throw new BadRequestException("Planned maintenance needs a start and an end time.");
            }
            if (!endsAt.isAfter(startsAt)) {
                throw new BadRequestException("The maintenance has to end after it starts.");
            }
            if (!endsAt.isAfter(now)) {
                throw new BadRequestException("The maintenance window has already passed.");
            }
        }
        StatusNotice notice = StatusNotice.builder()
                .id(UUID.randomUUID()).kind(req.kind()).impact(impact)
                .title(req.title().strip()).message(req.message().strip())
                .startsAt(startsAt).endsAt(endsAt).createdBy(createdBy)
                .createdAt(now).updatedAt(now).build();
        Notice view = toView(notices.save(notice), now);
        evictCache();
        return view;
    }

    @Transactional
    public Notice addUpdate(UUID id, AddUpdateRequest req) {
        Instant now = clock.instant();
        StatusNotice notice = notices.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Status notice", id));
        if (notice.endedAt(now) != null) {
            throw new BadRequestException("This notice is already closed.");
        }
        notice.getUpdates().add(StatusNoticeUpdate.builder().id(UUID.randomUUID()).notice(notice)
                .message(req.message().strip()).resolved(req.resolve()).createdAt(now).build());
        if (req.resolve()) {
            notice.setResolvedAt(now);
        }
        notice.setUpdatedAt(now);
        Notice view = toView(notices.save(notice), now);
        evictCache();
        return view;
    }

    /** Admin: removes a notice posted by mistake. */
    @Transactional
    public void delete(UUID id) {
        StatusNotice notice = notices.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Status notice", id));
        notices.delete(notice);
        evictCache();
    }

    private static Instant endOrNow(StatusNotice n, Instant now) {
        Instant ended = n.endedAt(now);
        if (ended != null) {
            return ended;
        }
        return n.getEndsAt() != null && n.getEndsAt().isBefore(now) ? n.getEndsAt() : now;
    }

    private static Notice toView(StatusNotice n, Instant now) {
        return new Notice(n.getId(), n.getKind(), n.getImpact(), n.getTitle(), n.getMessage(), n.getStartsAt(),
                n.getEndsAt(), n.endedAt(now), n.isExcludedFromSla(), n.getCreatedAt(),
                n.getUpdates().stream().map(u -> new NoticeUpdate(u.getMessage(), u.isResolved(), u.getCreatedAt())).toList());
    }

    private static Double percent(List<UptimeCalculator.Day> days) {
        long counted = days.stream().mapToLong(UptimeCalculator.Day::countedMinutes).sum();
        long down = days.stream().mapToLong(UptimeCalculator.Day::downMinutes).sum();
        return counted == 0 ? null : Math.round(100_000.0 * (counted - down) / counted) / 1000.0;
    }

    private static State worse(State a, State b) {
        return a.ordinal() >= b.ordinal() ? a : b;
    }
}
