package com.viralgaraj.lms.service;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Who may be emailed, per deployment:
 * <ul>
 *   <li>{@code LIVE} — production: every real user is emailed.</li>
 *   <li>{@code SANDBOX} — dev / staging: only addresses on {@code MAIL_SANDBOX_ALLOW}
 *       (full addresses or {@code @domain}) are emailed; the rest are recorded as suppressed.</li>
 *   <li>{@code OFF} — nothing is sent ({@code MAIL_ENABLED=false} or no SMTP configured).</li>
 * </ul>
 */
@Component
public class MailPolicy {

    public enum Mode { LIVE, SANDBOX, OFF }

    private final ObjectProvider<JavaMailSender> senderProvider;
    private final boolean enabled;
    private final Mode configured;
    private final List<String> allow;

    public MailPolicy(ObjectProvider<JavaMailSender> senderProvider,
                      @Value("${app.mail.enabled:false}") boolean enabled,
                      @Value("${app.mail.mode:live}") String mode,
                      @Value("${app.mail.sandbox-allow:}") String allow) {
        this.senderProvider = senderProvider;
        this.enabled = enabled;
        this.configured = "sandbox".equalsIgnoreCase(mode.trim()) ? Mode.SANDBOX : Mode.LIVE;
        this.allow = Arrays.stream(allow.split(","))
                .map(s -> s.trim().toLowerCase(Locale.ROOT)).filter(s -> !s.isEmpty()).toList();
    }

    public Mode mode() {
        return enabled && senderProvider.getIfAvailable() != null ? configured : Mode.OFF;
    }

    public List<String> sandboxAllowList() {
        return allow;
    }

    /** In sandbox mode, whether this address is on the allow-list. */
    public boolean allowedInSandbox(String to) {
        String addr = to.trim().toLowerCase(Locale.ROOT);
        int at = addr.lastIndexOf('@');
        String domain = at < 0 ? "" : addr.substring(at);
        return allow.contains(addr) || (!domain.isEmpty() && allow.contains(domain));
    }

    /**
     * Addresses that can never receive mail (RFC 2606 / 6761 reserved names). Sending to them
     * only produces bounces from the real SMTP account.
     */
    public static boolean isUndeliverable(String to) {
        if (to == null) {
            return true;
        }
        int at = to.lastIndexOf('@');
        String domain = (at < 0 ? to : to.substring(at + 1)).trim().toLowerCase(Locale.ROOT);
        return domain.isEmpty()
                || domain.endsWith(".invalid") || domain.endsWith(".test") || domain.endsWith(".example")
                || domain.endsWith(".localhost")
                || domain.equals("example.com") || domain.equals("example.org") || domain.equals("example.net");
    }
}
