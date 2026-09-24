package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.PlatformSettings;
import com.viralgaraj.lms.repository.PlatformSettingsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * When the daily deadline-email job runs: switched on/off and timed from the admin
 * screen (stored in platform_settings). Until an admin sets it, the
 * DEADLINE_EMAILS_ENABLED environment variable decides.
 */
@Service
@RequiredArgsConstructor
public class DeadlineJobSettings {

    private final PlatformSettingsRepository repository;

    @Value("${app.notifications.deadline-emails-enabled:false}")
    private boolean envEnabled;

    @Value("${app.notifications.timezone:Asia/Colombo}")
    private String timezone;

    public record State(boolean enabled, int hour, String timezone, LocalDate lastRun, Instant nextRunAt) {
    }

    @Transactional(readOnly = true)
    public State state() {
        PlatformSettings s = current();
        boolean enabled = effectiveEnabled(s);
        return new State(enabled, s.getDeadlineEmailHour(), timezone, s.getDeadlineEmailsLastRun(),
                enabled ? nextRun(s) : null);
    }

    @Transactional
    public State update(boolean enabled, int hour) {
        if (hour < 0 || hour > 23) {
            throw new BadRequestException("Choose an hour between 0 and 23.");
        }
        PlatformSettings s = current();
        s.setDeadlineEmailsEnabled(enabled);
        s.setDeadlineEmailHour((short) hour);
        repository.save(s);
        return state();
    }

    /**
     * Whether the job should run now: enabled, at or past today's hour, and not yet run
     * today. Marks today as run in the same step, so only one instance (and one tick) wins.
     */
    @Transactional
    public boolean claimRun(ZonedDateTime now) {
        PlatformSettings s = repository.findByIdForUpdate(PlatformSettings.ID).orElse(null);
        if (s == null || !effectiveEnabled(s) || now.getHour() < s.getDeadlineEmailHour()) {
            return false;
        }
        LocalDate today = now.toLocalDate();
        if (s.getDeadlineEmailsLastRun() != null && !s.getDeadlineEmailsLastRun().isBefore(today)) {
            return false;
        }
        s.setDeadlineEmailsLastRun(today);
        repository.save(s);
        return true;
    }

    public ZoneId zone() {
        return ZoneId.of(timezone);
    }

    private boolean effectiveEnabled(PlatformSettings s) {
        return s.getDeadlineEmailsEnabled() != null ? s.getDeadlineEmailsEnabled() : envEnabled;
    }

    private Instant nextRun(PlatformSettings s) {
        ZonedDateTime now = ZonedDateTime.now(zone());
        ZonedDateTime todayRun = now.toLocalDate().atTime(s.getDeadlineEmailHour(), 0).atZone(zone());
        boolean ranToday = s.getDeadlineEmailsLastRun() != null && !s.getDeadlineEmailsLastRun().isBefore(now.toLocalDate());
        // Not yet run today: it runs at the hour, or within a few minutes if the hour has passed.
        ZonedDateTime next = ranToday ? todayRun.plusDays(1) : (now.isBefore(todayRun) ? todayRun : now.plusMinutes(5));
        return next.toInstant();
    }

    private PlatformSettings current() {
        return repository.findById(PlatformSettings.ID).orElseGet(() -> PlatformSettings.builder().build());
    }
}
