package com.viralgaraj.lms.service;

import com.viralgaraj.lms.repository.BroadcastRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/**
 * Emails a broadcast to its recipients in the background, so composing one never waits on SMTP.
 * Failures (bad address, SMTP error) are counted, never thrown; the outcome is stored on the broadcast.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class BroadcastMailer {

    private final EmailService emailService;
    private final BroadcastRepository broadcastRepository;

    @Async
    public void deliver(UUID broadcastId, String title, String message, String sender, List<String> emails) {
        EmailTemplates.Rendered mail = EmailTemplates.broadcast(title, message, sender, emailService.frontendUrl() + "/dashboard");
        int sent = 0;
        int failed = 0;
        for (String to : emails) {
            if (emailService.sendHtml(to, mail.subject(), mail.html(), "broadcast")) {
                sent++;
            } else {
                failed++;
            }
        }
        log.info("Broadcast {} emailed: sent={} failed={}", broadcastId, sent, failed);
        broadcastRepository.recordEmailResult(broadcastId, sent, failed);
    }
}
