package com.viralgaraj.lms.service;

import com.viralgaraj.lms.repository.BroadcastRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BroadcastMailerTest {

    @Mock EmailService emailService;
    @Mock BroadcastRepository broadcastRepository;
    @InjectMocks BroadcastMailer mailer;

    @Test
    void sendsToEveryoneAndRecordsSuccessAndFailureCounts() {
        UUID id = UUID.randomUUID();
        when(emailService.frontendUrl()).thenReturn("http://localhost:3000");
        when(emailService.sendHtml(eq("a@x.com"), any(), any(), any())).thenReturn(true);
        when(emailService.sendHtml(eq("b@x.com"), any(), any(), any())).thenReturn(false);
        when(emailService.sendHtml(eq("c@x.com"), any(), any(), any())).thenReturn(true);

        mailer.deliver(id, "Hello", "Line 1\nLine 2", "Admin", List.of("a@x.com", "b@x.com", "c@x.com"));

        verify(broadcastRepository).recordEmailResult(id, 2, 1);
    }

    @Test
    void emailBodyEscapesHtmlAndKeepsLineBreaks() {
        EmailTemplates.Rendered r = EmailTemplates.broadcast("<b>Hi</b>", "a\nb <script>", "Admin", "http://x");
        assertThat(r.subject()).isEqualTo("[Spaize Trans] <b>Hi</b>");
        assertThat(r.html()).contains("&lt;b&gt;Hi&lt;/b&gt;").contains("a<br>b").contains("&lt;script&gt;").doesNotContain("<script>");
    }
}
