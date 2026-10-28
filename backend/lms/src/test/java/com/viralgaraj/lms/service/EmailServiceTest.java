package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.EmailOutbox;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.repository.EmailOutboxRepository;
import com.viralgaraj.lms.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** EmailService decides who may be emailed and queues to the outbox; it never talks to SMTP. */
@SuppressWarnings("unchecked")
@ExtendWith(OutputCaptureExtension.class)
class EmailServiceTest {

    private final Company acme = Fixtures.company("Acme");
    private final User user = Fixtures.user(acme, Role.EMPLOYEE, "Al Ice");
    private final EmailOutboxRepository outbox = mock(EmailOutboxRepository.class);
    private final UserRepository users = mock(UserRepository.class);

    private EmailService service(boolean enabled, String mode, String allow, boolean smtp) {
        return service(enabled, mode, allow, smtp, false);
    }

    private EmailService service(boolean enabled, String mode, String allow, boolean smtp, boolean logLinks) {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(smtp ? mock(JavaMailSender.class) : null);
        when(users.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        return new EmailService(new MailPolicy(provider, enabled, mode, allow), outbox, users,
                "http://localhost:3000/", logLinks);
    }

    private EmailOutbox saved() {
        ArgumentCaptor<EmailOutbox> c = ArgumentCaptor.forClass(EmailOutbox.class);
        verify(outbox).save(c.capture());
        return c.getValue();
    }

    @Test
    void liveModeQueuesRealUsers() {
        EmailService s = service(true, "live", "", true);
        assertThat(s.queue("someone@realco.com", "Hi", "<p>x</p>", "reminder")).isEqualTo(EmailService.Outcome.QUEUED);
        EmailOutbox o = saved();
        assertThat(o.getStatus()).isEqualTo(EmailOutbox.Status.QUEUED);
        assertThat(o.getHtml()).isEqualTo("<p>x</p>");
        assertThat(o.isSensitive()).isFalse();
    }

    @Test
    void demoAccountsAreNeverEmailed() {
        EmailService s = service(true, "live", "", true);
        user.setEmailSuppressed(true);
        when(users.findByEmailIgnoreCase(user.getEmail())).thenReturn(Optional.of(user));

        s.sendInvite(user, "tok");

        EmailOutbox o = saved();
        assertThat(o.getStatus()).isEqualTo(EmailOutbox.Status.SUPPRESSED);
        assertThat(o.getSuppressReason()).contains("turned off");
        // A suppressed invite never keeps its one-time link.
        assertThat(o.getHtml()).isNull();
        assertThat(o.getUserId()).isEqualTo(user.getId());
    }

    @Test
    void sandboxOnlyEmailsTheAllowList() {
        EmailService s = service(true, "sandbox", "me@gmail.com, @mycompany.lk", true);
        assertThat(s.queue("me@gmail.com", "s", "h", "k")).isEqualTo(EmailService.Outcome.QUEUED);
        assertThat(s.queue("anyone@mycompany.lk", "s", "h", "k")).isEqualTo(EmailService.Outcome.QUEUED);
        assertThat(s.queue("stranger@gmail.com", "s", "h", "k")).isEqualTo(EmailService.Outcome.SUPPRESSED);
    }

    @Test
    void reservedDomainsAreNeverMailed() {
        EmailService s = service(true, "live", "", true);
        assertThat(s.sendHtml("qa@example.invalid", "s", "<p>x</p>", "test")).isFalse();
        assertThat(saved().getSuppressReason()).contains("Reserved");
    }

    @Test
    void offWhenDisabledOrNoSmtp() {
        assertThat(service(false, "live", "", true).mode()).isEqualTo(MailPolicy.Mode.OFF);
        EmailService noSmtp = service(true, "live", "", false);
        assertThat(noSmtp.mode()).isEqualTo(MailPolicy.Mode.OFF);
        assertThat(noSmtp.isDeliveryEnabled()).isFalse();
        noSmtp.sendPasswordReset(user, "tok");
        assertThat(saved().getStatus()).isEqualTo(EmailOutbox.Status.SUPPRESSED);
    }

    @Test
    void aNameIsShownAsTextNotMarkupInInviteAndResetEmails() {
        // A name like this would otherwise put a working link into the email.
        User sneaky = Fixtures.user(acme, Role.EMPLOYEE, "<a/href='https://evil.example'>Click</a> X");
        EmailService s = service(true, "live", "", true);

        s.sendInvite(sneaky, "tok");
        s.sendPasswordReset(sneaky, "tok");

        ArgumentCaptor<EmailOutbox> c = ArgumentCaptor.forClass(EmailOutbox.class);
        verify(outbox, org.mockito.Mockito.times(2)).save(c.capture());
        assertThat(c.getAllValues()).allSatisfy(o -> {
            assertThat(o.getHtml()).doesNotContain("<a/href");
            assertThat(o.getHtml()).contains("&lt;a/href");
        });
    }

    @Test
    void oneTimeLinkEmailsAreMarkedSensitive() {
        EmailService s = service(true, "live", "", true);
        s.sendPasswordReset(user, "tok");
        EmailOutbox o = saved();
        assertThat(o.getStatus()).isEqualTo(EmailOutbox.Status.QUEUED);
        assertThat(o.isSensitive()).isTrue();
        assertThat(o.getHtml()).contains("http://localhost:3000/auth/reset-password?token=tok");
    }

    @Test
    void suppressedOneTimeLinksAreNotLoggedByDefault(CapturedOutput output) {
        // Email off (production before SES) and sandbox (staging) both suppress these emails.
        service(false, "live", "", true).sendPasswordReset(user, "secret-off");
        service(true, "sandbox", "", true).sendInvite(user, "secret-sandbox");
        assertThat(output).contains("password reset email to " + user.getEmail());
        assertThat(output).doesNotContain("secret-off").doesNotContain("secret-sandbox").doesNotContain("Link:");
    }

    @Test
    void suppressedOneTimeLinksAreLoggedWhenLogLinksIsOn(CapturedOutput output) {
        service(false, "live", "", true, true).sendPasswordReset(user, "dev-token");
        assertThat(output).contains("Link: http://localhost:3000/auth/reset-password?token=dev-token");
    }

    @Test
    void queuingNeverThrows() {
        EmailService s = service(true, "live", "", true);
        when(outbox.save(any())).thenAnswer(inv -> inv.getArgument(0));
        s.sendInvite(user, "tok");
        verify(outbox).save(any());
    }
}
