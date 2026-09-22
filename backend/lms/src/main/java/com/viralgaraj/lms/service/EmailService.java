package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.User;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;

/**
 * Sends transactional emails (account invites, password resets) over SMTP.
 *
 * <p>Delivery is resilient by design: a send failure is logged but never thrown,
 * so a flaky mail server can't roll back user creation. When mail is disabled or
 * no {@link JavaMailSender} is configured, the link is logged for local use.
 */
@Slf4j
@Service
public class EmailService {

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final boolean enabled;
    private final String from;
    private final String frontendUrl;

    public EmailService(ObjectProvider<JavaMailSender> mailSenderProvider,
                        @Value("${app.mail.enabled:false}") boolean enabled,
                        @Value("${app.mail.from:LearnIQ <no-reply@learniq.local>}") String from,
                        @Value("${app.frontend-url:http://localhost:3000}") String frontendUrl) {
        this.mailSenderProvider = mailSenderProvider;
        this.enabled = enabled;
        this.from = from;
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
                  <h2 style="color:#0b7285">Welcome to LearnIQ, %s 👋</h2>
                  <p>An account has been created for you. To get started, set your password and sign in:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#0b7285;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Set your password
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 7 days. If the button doesn't work, paste this URL into your browser:</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(name, link, link);
        send(user.getEmail(), "You're invited to LearnIQ — set your password", html, "invite", link);
    }

    /** A self-registered request was approved: same set-password link as an invite. */
    public void sendApproval(User user, String rawToken) {
        String link = frontendUrl + "/auth/accept-invite?token=" + rawToken;
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#0b7285">You're approved, %s 🎉</h2>
                  <p>Your request to join LearnIQ was approved. Set your password to sign in:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#0b7285;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Set your password
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 7 days. If the button doesn't work, paste this URL into your browser:</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(firstName(user)), link, link);
        send(user.getEmail(), "Your LearnIQ access was approved — set your password", html, "approval", link);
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
                  <h2 style="color:#0b7285">New access request</h2>
                  <p>Hi %s, <b>%s</b> (%s) has asked to join <b>%s</b> on LearnIQ and is waiting for approval.</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#0b7285;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Review request
                    </a>
                  </p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(firstName(approver)),
                EmailTemplates.escapeHtml(requester.getFullName()), EmailTemplates.escapeHtml(requester.getEmail()),
                EmailTemplates.escapeHtml(company), link);
        send(approver.getEmail(), "New access request: " + requester.getFullName(), html, "access request", null);
    }

    /** Send a password-reset link to a user who requested one. */
    public void sendPasswordReset(User user, String rawToken) {
        String link = frontendUrl + "/auth/reset-password?token=" + rawToken;
        String name = firstName(user);
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#0b7285">Reset your LearnIQ password</h2>
                  <p>Hi %s, we received a request to reset your password. Click below to choose a new one:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#0b7285;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Reset password
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(name, link, link);
        send(user.getEmail(), "Reset your LearnIQ password", html, "password reset", link);
    }

    /** Confirm-your-new-address link, sent to the NEW email (proves the user can receive mail there). */
    public void sendEmailChangeConfirmation(User user, String newEmail, String rawToken) {
        String link = frontendUrl + "/auth/confirm-email-change?token=" + rawToken;
        String name = firstName(user);
        String html = """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2933">
                  <h2 style="color:#0b7285">Confirm your new LearnIQ email</h2>
                  <p>Hi %s, you asked to change your LearnIQ sign-in email to this address. Confirm it below:</p>
                  <p style="margin:28px 0">
                    <a href="%s" style="background:#0b7285;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
                      Confirm new email
                    </a>
                  </p>
                  <p style="color:#697786;font-size:13px">This link expires in 30 minutes. If you didn't request this, you can safely ignore this email — your sign-in email won't change.</p>
                  <p style="color:#697786;font-size:13px;word-break:break-all">%s</p>
                </div>
                """.formatted(EmailTemplates.escapeHtml(name), link, link);
        send(newEmail, "Confirm your new LearnIQ email", html, "email change", link);
    }

    /** True when a send would actually go out over SMTP (mail enabled and a sender configured). */
    public boolean isDeliveryEnabled() {
        return enabled && mailSenderProvider.getIfAvailable() != null;
    }

    /** Base URL of the frontend, without a trailing slash. */
    public String frontendUrl() {
        return frontendUrl;
    }

    /**
     * Send an already-rendered HTML email (used by the deadline emails).
     *
     * @return true only if the message was handed to the SMTP server; false when
     *         delivery is disabled or failed, so callers can retry later
     */
    public boolean sendHtml(String to, String subject, String html, String kind) {
        return send(to, subject, html, kind, null);
    }

    /**
     * Addresses that can never receive mail (RFC 2606 / 6761 reserved names). Sending to them
     * only produces bounces from the real SMTP account, so they are treated like "mail disabled".
     */
    static boolean isUndeliverable(String to) {
        if (to == null) {
            return true;
        }
        int at = to.lastIndexOf('@');
        String domain = (at < 0 ? to : to.substring(at + 1)).trim().toLowerCase();
        return domain.isEmpty()
                || domain.endsWith(".invalid") || domain.endsWith(".test") || domain.endsWith(".example")
                || domain.endsWith(".localhost")
                || domain.equals("example.com") || domain.equals("example.org") || domain.equals("example.net");
    }

    private boolean send(String to, String subject, String html, String kind, String link) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (isUndeliverable(to)) {
            log.info("[reserved address] {} email to {} not sent{}", kind, to, link != null ? ". Link: " + link : "");
            return false;
        }
        if (!enabled || sender == null) {
            if (link != null) {
                log.info("[mail disabled] {} link for {}: {}", kind, to, link);
            } else {
                log.info("[mail disabled] {} email to {} not sent", kind, to);
            }
            return false;
        }
        try {
            MimeMessage message = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
            helper.setFrom(from);
            helper.setTo(to);
            helper.setSubject(subject);
            helper.setText(html, true);
            sender.send(message);
            log.info("Sent {} email to {}", kind, to);
            return true;
        } catch (Exception ex) {
            // Never propagate: a mail failure must not roll back the surrounding
            // transaction (e.g. user creation). Log the link so recovery is possible.
            log.error("Failed to send {} email to {} ({}).{}", kind, to, ex.getMessage(),
                    link != null ? " Link: " + link : "");
            return false;
        }
    }

    private static String firstName(User user) {
        String full = user.getFullName();
        if (full == null || full.isBlank()) {
            return "there";
        }
        return full.trim().split("\\s+")[0];
    }
}
