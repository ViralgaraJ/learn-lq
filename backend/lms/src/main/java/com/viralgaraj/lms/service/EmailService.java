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

    private void send(String to, String subject, String html, String kind, String link) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (!enabled || sender == null) {
            log.info("[mail disabled] {} link for {}: {}", kind, to, link);
            return;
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
        } catch (Exception ex) {
            // Never propagate: a mail failure must not roll back the surrounding
            // transaction (e.g. user creation). Log the link so recovery is possible.
            log.error("Failed to send {} email to {} ({}). Link: {}", kind, to, ex.getMessage(), link);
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
