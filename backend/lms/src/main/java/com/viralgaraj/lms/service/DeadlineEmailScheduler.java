package com.viralgaraj.lms.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Runs the deadline-email job once a day (default 08:00, {@code app.notifications.timezone}).
 * Only active when {@code DEADLINE_EMAILS_ENABLED=true}.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.notifications.deadline-emails-enabled", havingValue = "true")
@RequiredArgsConstructor
public class DeadlineEmailScheduler {

    private final DeadlineEmailService deadlineEmailService;

    @Value("${app.notifications.timezone:Asia/Colombo}")
    private String timezone;

    @Scheduled(cron = "${app.notifications.email-cron:0 0 8 * * *}", zone = "${app.notifications.timezone:Asia/Colombo}")
    public void runDaily() {
        try {
            deadlineEmailService.run(LocalDate.now(ZoneId.of(timezone)), false, null);
        } catch (RuntimeException ex) {
            // A scheduled task must never die: the next day's run should still fire.
            log.error("Daily deadline email run failed: {}", ex.getMessage(), ex);
        }
    }
}
