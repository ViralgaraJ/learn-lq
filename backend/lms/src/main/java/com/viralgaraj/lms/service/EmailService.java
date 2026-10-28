package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.EmailOutbox;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.repository.EmailOutboxRepository;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Instant;

/**
 * Composes every email the platform sends and hands it to the outbox
 * ({@link EmailOutboxService} delivers it over SMTP with retries).
 *
 * <p>Queuing never throws and never talks to the mail server, so a flaky SMTP
 * server can't slow down or roll back the request that caused the email.
 * {@link MailPolicy} decides who may be emailed on this deployment.
 */
@Slf4j
@Service
public class EmailService {

    private final MailPolicy policy;
    private final EmailOutboxRepository outbox;
    private final UserRepository userRepository;
    private final String frontendUrl;
    private final boolean logLinks;

    public EmailService(MailPolicy policy, EmailOutboxRepository outbox, UserRepository userRepository,
                        @Value("${app.frontend-url:http://localhost:3000}") String frontendUrl,
                        @Value("${app.mail.log-links:false}") boolean logLinks) {
        this.policy = policy;
        this.outbox = outbox;
        this.userRepository = userRepository;
        this.logLinks = logLinks;
        this.frontendUrl = frontendUrl.endsWith("/")
                ? frontendUrl.substring(0, frontendUrl.length() - 1)
                : frontendUrl;
    }

    /** Invite a newly-created account to set its first password. */
    public void sendInvite(User user, String rawToken) {
        String link = frontendUrl + "/auth/accept-invite?token=" + rawToken;
        String name = firstName(user);
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#1B2A4A">Welcome to Spaize Trans, %s 👋</h2>
                  <p>An account has been created for you. To get started, set your password and sign in:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#1B2A4A;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Set your password
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 7 days. If the button doesn't work, paste this URL into your browser:</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(name), link, link);
        enqueue(user.getEmail(), "You're invited to Spaize Trans — set your password", html, "invite", link);
    }

    /** A self-registered request was approved: same set-password link as an invite. */
    public void sendApproval(User user, String rawToken) {
        String link = frontendUrl + "/auth/accept-invite?token=" + rawToken;
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#1B2A4A">You're approved, %s 🎉</h2>
                  <p>Your request to join Spaize Trans was approved. Set your password to sign in:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#1B2A4A;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Set your password
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 7 days. If the button doesn't work, paste this URL into your browser:</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(firstName(user)), link, link);
        enqueue(user.getEmail(), "Your Spaize Trans access was approved — set your password", html, "approval", link);
    }

    /** Tell an approver (company HR or platform admin) that someone is waiting for a decision. */
    public void sendAccessRequestNotice(User approver, User requester) {
        String page = approver.getRole() == com.viralgaraj.lms.domain.enums.Role.ADMIN ? "admin" : "hr";
        String link = frontendUrl + (approver.getRole() == com.viralgaraj.lms.domain.enums.Role.ADMIN
                ? "/dashboard/admin/users?filter=requests"
                : "/dashboard/hr/access-requests");
        String company = requester.getCompany() != null ? requester.getCompany().getName() : "your company";
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#1B2A4A">New access request</h2>
                  <p>Hi %s, <b>%s</b> (%s) has asked to join <b>%s</b> on Spaize Trans and is waiting for approval.</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#1B2A4A;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Review request
                    </a>
                  </p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(firstName(approver)),
                EmailTemplates.escapeHtml(requester.getFullName()), EmailTemplates.escapeHtml(requester.getEmail()),
                EmailTemplates.escapeHtml(company), link);
        enqueue(approver.getEmail(), "New access request: " + requester.getFullName(), html, "access request", null);
    }

    /** Send a password-reset link to a user who requested one. */
    public void sendPasswordReset(User user, String rawToken) {
        String link = frontendUrl + "/auth/reset-password?token=" + rawToken;
        String name = firstName(user);
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#1B2A4A">Reset your Spaize Trans password</h2>
                  <p>Hi %s, we received a request to reset your password. Click below to choose a new one:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#1B2A4A;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Reset password
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(name), link, link);
        enqueue(user.getEmail(), "Reset your Spaize Trans password", html, "password reset", link);
    }

    /** Confirm-your-new-address link, sent to the NEW email (proves the user can receive mail there). */
    public void sendEmailChangeConfirmation(User user, String newEmail, String rawToken) {
        String link = frontendUrl + "/auth/confirm-email-change?token=" + rawToken;
        String name = firstName(user);
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#1B2A4A">Confirm your new Spaize Trans email</h2>
                  <p>Hi %s, you asked to change your Spaize Trans sign-in email to this address. Confirm it below:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#1B2A4A;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Confirm new email
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 30 minutes. If you didn't request this, you can safely ignore this email — your sign-in email won't change.</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(name), link, link);
        enqueue(newEmail, "Confirm your new Spaize Trans email", html, "email change", link);
    }

    /** True when emails can actually go out (mode LIVE or SANDBOX, SMTP configured). */
    public boolean isDeliveryEnabled() {
        return policy.mode() != MailPolicy.Mode.OFF;
    }

    public MailPolicy.Mode mode() {
        return policy.mode();
    }

    /** Base URL of the frontend, without a trailing slash. */
    public String frontendUrl() {
        return frontendUrl;
    }

    /** What happened to an email handed to {@link #queue}. */
    public enum Outcome {
        /** In the outbox; the worker delivers it (with retries). */
        QUEUED,
        /** Recorded but deliberately not sent (demo account, sandbox, delivery off, reserved address). */
        SUPPRESSED
    }

    /**
     * Send an already-rendered HTML email.
     *
     * @return true when it was queued for delivery; false when it was suppressed
     */
    public boolean sendHtml(String to, String subject, String html, String kind) {
        return queue(to, subject, html, kind) == Outcome.QUEUED;
    }

    /** Queue a rendered email (non-sensitive: it can be resent from the admin log). */
    public Outcome queue(String to, String subject, String html, String kind) {
        return enqueue(to, subject, html, kind, null);
    }

    /**
     * Writes the email to the outbox, joining the caller's transaction when there is one:
     * if the change that caused the email rolls back, the email is never sent.
     * {@code link} marks a sensitive email (one-time link): its body is erased once
     * final and the link is only logged when app.mail.log-links is on (local dev, e2e).
     */
    private Outcome enqueue(String to, String subject, String html, String kind, String link) {
        String recipient = to == null ? "" : to.trim();
        User user = recipient.isEmpty() ? null : userRepository.findByEmailIgnoreCase(recipient).orElse(null);
        MailPolicy.Mode mode = policy.mode();

        String reason = null;
        if (MailPolicy.isUndeliverable(recipient)) {
            reason = "Reserved address (can't receive mail)";
        } else if (user != null && user.isEmailSuppressed()) {
            reason = "Email is turned off for this person";
        } else if (mode == MailPolicy.Mode.OFF) {
            reason = "Email delivery is off on this server";
        } else if (mode == MailPolicy.Mode.SANDBOX && !policy.allowedInSandbox(recipient)) {
            reason = "Sandbox mode: not on the allow-list";
        }

        Instant now = Instant.now();
        boolean sensitive = link != null;
        outbox.save(EmailOutbox.builder()
                .kind(kind).recipient(recipient.isEmpty() ? "(none)" : recipient)
                .userId(user != null ? user.getId() : null)
                .subject(subject.length() > 500 ? subject.substring(0, 500) : subject)
                .html(reason != null && sensitive ? null : html)
                .sensitive(sensitive)
                .status(reason == null ? EmailOutbox.Status.QUEUED : EmailOutbox.Status.SUPPRESSED)
                .suppressReason(reason)
                .nextAttemptAt(now).createdAt(now)
                .build());

        if (reason == null) {
            log.info("Queued {} email to {}", kind, recipient);
            return Outcome.QUEUED;
        }
        // A logged one-time link works for whoever reads the log, so it's only logged when
        // app.mail.log-links is on (local development and e2e tests).
        boolean logLink = link != null && logLinks;
        log.info("[suppressed: {}] {} email to {}{}", reason, kind, recipient, logLink ? ". Link: " + link : "");
        return Outcome.SUPPRESSED;
    }

    private static String firstName(User user) {
        String full = user.getFullName();
        if (full == null || full.isBlank()) {
            return "there";
        }
        return full.trim().split("\\s+")[0];
    }
}
