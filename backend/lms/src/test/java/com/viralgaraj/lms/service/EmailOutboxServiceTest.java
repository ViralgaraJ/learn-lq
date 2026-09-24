package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.domain.EmailOutbox;
import com.viralgaraj.lms.repository.EmailOutboxRepository;
import jakarta.mail.SendFailedException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.*;

@SuppressWarnings("unchecked")
class EmailOutboxServiceTest {

    private final EmailOutboxRepository repo = mock(EmailOutboxRepository.class);
    private final JavaMailSender sender = mock(JavaMailSender.class);
    private final Map<UUID, EmailOutbox> rows = new HashMap<>();
    private EmailOutboxService service;

    @BeforeEach
    void setUp() {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
        TransactionStatus st = new SimpleTransactionStatus();
        when(tm.getTransaction(any())).thenReturn(st);
        MailPolicy policy = new MailPolicy(provider, true, "live", "");
        service = new EmailOutboxService(repo, provider, policy, tm, "LearnIQ <no-reply@x.com>", 30, 90);

        when(sender.createMimeMessage()).thenAnswer(inv -> new MimeMessage((jakarta.mail.Session) null));
        when(repo.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));
        when(repo.save(any())).thenAnswer(inv -> {
            EmailOutbox o = inv.getArgument(0);
            if (o.getId() == null) {
                o.setId(UUID.randomUUID());
            }
            rows.put(o.getId(), o);
            return o;
        });
        when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(rows.get(inv.<UUID>getArgument(0))));
    }

    private EmailOutbox queued(boolean sensitive) {
        EmailOutbox o = EmailOutbox.builder().id(UUID.randomUUID()).kind("invite").recipient("a@realco.com")
                .subject("Hi").html("<p>link</p>").sensitive(sensitive).status(EmailOutbox.Status.QUEUED)
                .nextAttemptAt(Instant.now()).createdAt(Instant.now()).build();
        rows.put(o.getId(), o);
        when(repo.lockDue(any(), anyInt())).thenReturn(List.of(o));
        return o;
    }

    @Test
    void sendsAndErasesOneTimeLinks() {
        EmailOutbox o = queued(true);

        assertThat(service.deliverDue()).isEqualTo(1);

        verify(sender).send(any(MimeMessage.class));
        assertThat(o.getStatus()).isEqualTo(EmailOutbox.Status.SENT);
        assertThat(o.getSentAt()).isNotNull();
        assertThat(o.getAttempts()).isEqualTo(1);
        assertThat(o.getHtml()).isNull();
    }

    @Test
    void temporaryFailureIsRetriedWithBackoff() {
        EmailOutbox o = queued(false);
        doThrow(new MailSendException("Connection timed out")).when(sender).send(any(MimeMessage.class));

        assertThat(service.deliverDue()).isZero();

        assertThat(o.getStatus()).isEqualTo(EmailOutbox.Status.QUEUED);
        assertThat(o.getAttempts()).isEqualTo(1);
        assertThat(o.getNextAttemptAt()).isAfter(Instant.now().plusSeconds(50));
        assertThat(o.getLastError()).contains("timed out");
        assertThat(o.getHtml()).isNotNull();
    }

    @Test
    void givesUpAfterTheLastAttempt() {
        EmailOutbox o = queued(true);
        o.setAttempts(EmailOutboxService.MAX_ATTEMPTS - 1);
        doThrow(new MailSendException("Connection timed out")).when(sender).send(any(MimeMessage.class));

        service.deliverDue();

        assertThat(o.getStatus()).isEqualTo(EmailOutbox.Status.FAILED);
        assertThat(o.getHtml()).isNull();
    }

    @Test
    void unknownMailboxFailsAtOnce() throws Exception {
        EmailOutbox o = queued(false);
        SendFailedException bad = new SendFailedException("550 5.1.1 User unknown", null,
                new InternetAddress[0], new InternetAddress[0], new InternetAddress[] {new InternetAddress("a@realco.com")});
        doThrow(new MailSendException("Failed messages", bad)).when(sender).send(any(MimeMessage.class));

        service.deliverDue();

        assertThat(o.getStatus()).isEqualTo(EmailOutbox.Status.FAILED);
        assertThat(o.getAttempts()).isEqualTo(1);
    }

    @Test
    void authenticationProblemsAreRetriedNotFailed() {
        assertThat(EmailOutboxService.isPermanent(new MailSendException("535 5.7.8 Authentication failed"))).isFalse();
        assertThat(EmailOutboxService.isPermanent(new MailSendException("550 5.1.1 No such user"))).isTrue();
        assertThat(EmailOutboxService.isPermanent(new MailSendException("421 Try again later"))).isFalse();
    }

    @Test
    void respectsTheRateLimit() {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
        when(tm.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        EmailOutboxService limited = new EmailOutboxService(repo, provider,
                new MailPolicy(provider, true, "live", ""), tm, "x@x.com", 1, 90);
        queued(false);

        assertThat(limited.deliverDue()).isEqualTo(1);
        assertThat(limited.deliverDue()).isZero();
        verify(repo, times(1)).lockDue(any(), anyInt());
    }

    @Test
    void resendQueuesACopyButNotOneTimeLinks() {
        EmailOutbox sent = queued(false);
        sent.setStatus(EmailOutbox.Status.SENT);
        EmailOutbox copy = service.resend(sent.getId());
        assertThat(copy.getStatus()).isEqualTo(EmailOutbox.Status.QUEUED);
        assertThat(copy.getId()).isNotEqualTo(sent.getId());
        assertThat(copy.getHtml()).isEqualTo(sent.getHtml());

        EmailOutbox invite = queued(true);
        invite.setStatus(EmailOutbox.Status.SENT);
        invite.setHtml(null);
        assertThatThrownBy(() -> service.resend(invite.getId())).isInstanceOf(BadRequestException.class);
    }
}
