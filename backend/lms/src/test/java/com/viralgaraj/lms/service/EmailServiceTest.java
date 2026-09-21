package com.viralgaraj.lms.service;

import com.viralgaraj.lms.Fixtures;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SuppressWarnings("unchecked")
class EmailServiceTest {

    private final Company acme = Fixtures.company("Acme");
    private final User user = Fixtures.user(acme, Role.EMPLOYEE, "Al Ice");

    private ObjectProvider<JavaMailSender> providerOf(JavaMailSender sender) {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        return provider;
    }

    @Test
    void reservedDomainsAreNeverMailed() {
        JavaMailSender sender = mock(JavaMailSender.class);
        EmailService service = new EmailService(providerOf(sender), true, "from@x.com", "http://localhost:3000");

        org.assertj.core.api.Assertions.assertThat(service.sendHtml("qa@example.invalid", "s", "<p>x</p>", "test")).isFalse();
        org.assertj.core.api.Assertions.assertThat(service.sendHtml("qa@example.com", "s", "<p>x</p>", "test")).isFalse();
        verify(sender, never()).send(any(MimeMessage.class));
    }

    @Test
    void doesNotSendWhenDisabled() {
        JavaMailSender sender = mock(JavaMailSender.class);
        EmailService service = new EmailService(providerOf(sender), false, "from@x.com", "http://localhost:3000");
        service.sendInvite(user, "tok");
        verify(sender, never()).send(any(MimeMessage.class));
    }

    @Test
    void doesNotSendWhenNoMailSenderConfigured() {
        EmailService service = new EmailService(providerOf(null), true, "from@x.com", "http://localhost:3000");
        assertThatCode(() -> service.sendInvite(user, "tok")).doesNotThrowAnyException();
    }

    @Test
    void sendsInviteWhenEnabled() {
        JavaMailSender sender = mock(JavaMailSender.class);
        when(sender.createMimeMessage()).thenReturn(new MimeMessage((jakarta.mail.Session) null));
        EmailService service = new EmailService(providerOf(sender), true, "from@x.com", "http://localhost:3000/");
        service.sendInvite(user, "tok");
        verify(sender).send(any(MimeMessage.class));
    }

    @Test
    void sendsPasswordReset() {
        JavaMailSender sender = mock(JavaMailSender.class);
        when(sender.createMimeMessage()).thenReturn(new MimeMessage((jakarta.mail.Session) null));
        EmailService service = new EmailService(providerOf(sender), true, "from@x.com", "http://localhost:3000");
        service.sendPasswordReset(user, "tok");
        verify(sender).send(any(MimeMessage.class));
    }

    @Test
    void swallowsSendFailures() {
        JavaMailSender sender = mock(JavaMailSender.class);
        when(sender.createMimeMessage()).thenReturn(new MimeMessage((jakarta.mail.Session) null));
        doThrow(new MailSendException("smtp down")).when(sender).send(any(MimeMessage.class));
        EmailService service = new EmailService(providerOf(sender), true, "from@x.com", "http://localhost:3000");
        // A delivery failure must never propagate (would otherwise roll back user creation).
        assertThatCode(() -> service.sendInvite(user, "tok")).doesNotThrowAnyException();
    }
}
