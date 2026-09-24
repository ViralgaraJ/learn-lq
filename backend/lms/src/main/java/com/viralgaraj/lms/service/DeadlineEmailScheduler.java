package com.viralgaraj.lms.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.ZonedDateTime;

/**
 * Runs the deadline-email job once a day at the hour set in Admin → Email alerts.
 * Checks every 5 minutes, so a server that was down at that hour catches up the
 * same day; {@link DeadlineJobSettings#claimRun} makes sure it runs only once a day.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DeadlineEmailScheduler {

    private final DeadlineEmailService deadlineEmailService;
    private final DeadlineJobSettings jobSettings;

    @Scheduled(cron = "0 */5 * * * *")
    public void tick() {
        try {
            ZonedDateTime now = ZonedDateTime.now(jobSettings.zone());
            if (jobSettings.claimRun(now)) {
                deadlineEmailService.run(now.toLocalDate(), false, null);
            }
        } catch (RuntimeException ex) {
            // A scheduled task must never die: the next check should still fire.
            log.error("Daily deadline email run failed: {}", ex.getMessage(), ex);
        }
    }
}
