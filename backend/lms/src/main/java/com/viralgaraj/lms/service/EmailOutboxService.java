package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.EmailOutbox;
import com.viralgaraj.lms.repository.EmailOutboxRepository;
import jakarta.mail.SendFailedException;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Delivers the outbox over SMTP.
 *
 * <ul>
 *   <li>At-least-once: rows are claimed with {@code FOR UPDATE SKIP LOCKED} and a
 *       lease, so several backend instances can run this safely and a crash mid-send
 *       only means the email is retried.</li>
 *   <li>Retries with backoff (1 min, 5 min, 30 min, 2 h, 6 h), then FAILED. A
 *       permanent rejection (unknown mailbox, 5xx) fails at once.</li>
 *   <li>Rate-limited ({@code MAIL_MAX_PER_MINUTE}) so the SMTP account isn't blocked.</li>
 * </ul>
 */
@Slf4j
@Service
public class EmailOutboxService {

    static final List<Duration> BACKOFF = List.of(Duration.ofMinutes(1), Duration.ofMinutes(5),
            Duration.ofMinutes(30), Duration.ofHours(2), Duration.ofHours(6));
    static final int MAX_ATTEMPTS = BACKOFF.size() + 1;
    private static final Duration LEASE = Duration.ofMinutes(5);
    private static final Pattern PERMANENT_SMTP = Pattern.compile("\\b5\\d\\d[ -]|\\b5\\.[1-7]\\.\\d+");

    private final EmailOutboxRepository outbox;
    private final ObjectProvider<JavaMailSender> senderProvider;
    private final MailPolicy policy;
    private final TransactionTemplate tx;
    private final String from;
    private final int maxPerMinute;
    private final int retentionDays;
    /** Send times within the last minute (this instance), for the rate limit. */
    private final Deque<Instant> recent = new ArrayDeque<>();

    public EmailOutboxService(EmailOutboxRepository outbox, ObjectProvider<JavaMailSender> senderProvider,
                              MailPolicy policy, PlatformTransactionManager txManager,
                              @Value("${app.mail.from:Spaize Trans <no-reply@learniq.local>}") String from,
                              @Value("${app.mail.max-per-minute:30}") int maxPerMinute,
                              @Value("${app.mail.retention-days:90}") int retentionDays) {
        this.outbox = outbox;
        this.senderProvider = senderProvider;
        this.policy = policy;
        this.tx = new TransactionTemplate(txManager);
        this.from = from;
        this.maxPerMinute = Math.max(1, maxPerMinute);
        this.retentionDays = Math.max(1, retentionDays);
    }

    @Scheduled(fixedDelayString = "${app.mail.poll-ms:5000}", initialDelayString = "${app.mail.poll-ms:5000}")
    public void tick() {
        try {
            deliverDue();
        } catch (RuntimeException ex) {
            log.error("Email outbox run failed: {}", ex.getMessage(), ex);
        }
    }

    /** @return how many emails were handed to the SMTP server */
    public int deliverDue() {
        JavaMailSender sender = senderProvider.getIfAvailable();
        if (sender == null || policy.mode() == MailPolicy.Mode.OFF) {
            return 0;
        }
        int budget = budget();
        if (budget <= 0) {
            return 0;
        }
        Instant now = Instant.now();
        List<EmailOutbox> claimed = tx.execute(s -> {
            List<EmailOutbox> due = outbox.lockDue(now, budget);
            for (EmailOutbox o : due) {
                o.setStatus(EmailOutbox.Status.SENDING);
                o.setNextAttemptAt(now.plus(LEASE));
            }
            return outbox.saveAll(due);
        });
        int sent = 0;
        for (EmailOutbox o : claimed == null ? List.<EmailOutbox>of() : claimed) {
            if (deliver(sender, o)) {
                sent++;
            }
        }
        return sent;
    }

    private boolean deliver(JavaMailSender sender, EmailOutbox o) {
        Exception error = null;
        if (o.getHtml() == null) {
            error = new IllegalStateException("Email body is missing");
        } else {
            try {
                MimeMessage message = sender.createMimeMessage();
                MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
                helper.setFrom(from);
                helper.setTo(o.getRecipient());
                helper.setSubject(o.getSubject());
                helper.setText(o.getHtml(), true);
                sender.send(message);
            } catch (Exception ex) {
                error = ex;
            }
        }
        recordSend();
        Exception failure = error;
        tx.executeWithoutResult(s -> {
            EmailOutbox row = outbox.findById(o.getId()).orElse(null);
            if (row == null) {
                return;
            }
            row.setAttempts(row.getAttempts() + 1);
            if (failure == null) {
                row.setStatus(EmailOutbox.Status.SENT);
                row.setSentAt(Instant.now());
                row.setLastError(null);
                if (row.isSensitive()) {
                    row.setHtml(null);
                }
            } else {
                boolean permanent = isPermanent(failure);
                row.setLastError(truncate(describe(failure), 1000));
                if (permanent || row.getAttempts() >= MAX_ATTEMPTS) {
                    row.setStatus(EmailOutbox.Status.FAILED);
                    if (row.isSensitive()) {
                        row.setHtml(null);
                    }
                } else {
                    row.setStatus(EmailOutbox.Status.QUEUED);
                    row.setNextAttemptAt(Instant.now().plus(BACKOFF.get(row.getAttempts() - 1)));
                }
            }
            outbox.save(row);
        });
        if (failure == null) {
            log.info("Sent {} email to {}", o.getKind(), o.getRecipient());
        } else {
            log.warn("Could not send {} email to {} (attempt {}): {}", o.getKind(), o.getRecipient(),
                    o.getAttempts() + 1, describe(failure));
        }
        return failure == null;
    }

    /** Queue a copy of a finished email (admin "Resend"). Emails with one-time links can't be resent. */
    public EmailOutbox resend(UUID id) {
        return tx.execute(s -> {
            EmailOutbox o = outbox.findById(id).orElseThrow(() -> new ResourceNotFoundException("Email not found"));
            if (o.getStatus() == EmailOutbox.Status.QUEUED || o.getStatus() == EmailOutbox.Status.SENDING) {
                throw new BadRequestException("This email is still waiting to be sent.");
            }
            if (o.isSensitive() || o.getHtml() == null) {
                throw new BadRequestException(
                        "This email contained a one-time link. Send a new invite or reset from the user's page instead.");
            }
            if (policy.mode() == MailPolicy.Mode.OFF) {
                throw new BadRequestException("Email delivery is off on this server.");
            }
            Instant now = Instant.now();
            return outbox.save(EmailOutbox.builder()
                    .kind(o.getKind()).recipient(o.getRecipient()).userId(o.getUserId())
                    .subject(o.getSubject()).html(o.getHtml()).sensitive(false)
                    .status(EmailOutbox.Status.QUEUED).nextAttemptAt(now).createdAt(now)
                    .build());
        });
    }

    /** Daily at 03:30: drop finished rows past the retention period. */
    @Scheduled(cron = "0 30 3 * * *")
    public void purge() {
        Integer n = tx.execute(s -> outbox.purgeOlderThan(Instant.now().minus(Duration.ofDays(retentionDays))));
        if (n != null && n > 0) {
            log.info("Email outbox: removed {} rows older than {} days", n, retentionDays);
        }
    }

    private synchronized int budget() {
        Instant cutoff = Instant.now().minusSeconds(60);
        while (!recent.isEmpty() && recent.peekFirst().isBefore(cutoff)) {
            recent.pollFirst();
        }
        return maxPerMinute - recent.size();
    }

    private synchronized void recordSend() {
        recent.addLast(Instant.now());
    }

    /** Unknown mailbox / rejected address / other 5xx: retrying won't help. */
    static boolean isPermanent(Throwable ex) {
        for (Throwable t = ex; t != null; t = t.getCause()) {
            if (t instanceof SendFailedException sfe && sfe.getInvalidAddresses() != null
                    && sfe.getInvalidAddresses().length > 0) {
                return true;
            }
            if (t instanceof jakarta.mail.internet.AddressException) {
                return true;
            }
            if (t.getClass().getSimpleName().contains("AddressFailed")) {
                return true;
            }
            String m = t.getMessage();
            if (m != null && PERMANENT_SMTP.matcher(m).find() && !m.contains("Authentication")) {
                return true;
            }
            if (t.getCause() == t) {
                break;
            }
        }
        return false;
    }

    private static String describe(Throwable ex) {
        Throwable root = ex;
        while (root.getCause() != null && root.getCause() != root) {
            root = root.getCause();
        }
        String m = root.getMessage() != null ? root.getMessage() : root.getClass().getSimpleName();
        return m.replaceAll("\\s+", " ").trim();
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }
}
