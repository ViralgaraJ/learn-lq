package com.viralgaraj.lms.service;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class EmailTemplatesTest {

    @Test
    void fillsPlaceholdersAndKeepsLineBreaks() {
        var r = EmailTemplates.render("Hi {{name}}", "Line one\nLine {{name}}", Map.of("name", "Mia"), null, null);
        assertThat(r.subject()).isEqualTo("Hi Mia");
        assertThat(r.html()).contains("Line one<br>Line Mia");
    }

    @Test
    void escapesHtmlFromBothTemplateAndValues() {
        var r = EmailTemplates.render("s", "<script>alert(1)</script> {{name}}",
                Map.of("name", "<img src=x onerror=1>"), null, null);
        assertThat(r.html()).doesNotContain("<script>").doesNotContain("<img");
        assertThat(r.html()).contains("&lt;script&gt;").contains("&lt;img");
    }

    @Test
    void subjectCannotInjectHeaders() {
        var r = EmailTemplates.render("Hello\r\nBcc: evil@x.com", "b", Map.of(), null, null);
        assertThat(r.subject()).doesNotContain("\n").doesNotContain("\r");
    }

    @Test
    void unknownPlaceholderStaysVisible() {
        var r = EmailTemplates.render("s", "Hi {{nmae}}", Map.of("name", "Mia"), null, null);
        assertThat(r.html()).contains("{{nmae}}");
    }

    @Test
    void linksBareUrlsAndAddsButton() {
        var r = EmailTemplates.render("s", "Go to https://example.com/x now", Map.of(), "Open", "https://app/dash");
        assertThat(r.html()).contains("<a href=\"https://example.com/x\"").contains("https://app/dash").contains(">Open<");
    }

    @Test
    void everyDefaultTemplateRendersWithItsSampleVariables() {
        for (DeadlineEmailType type : DeadlineEmailType.values()) {
            var vars = EmailTemplates.sampleVariables(type, "Acme", "http://x/dash");
            var r = EmailTemplates.render(EmailTemplates.defaultSubject(type), EmailTemplates.defaultBody(type),
                    vars, "Open", "http://x/dash");
            assertThat(r.subject()).doesNotContain("{{");
            assertThat(r.html()).doesNotContain("{{");
            EmailTemplates.placeholders(type).forEach(p -> assertThat(vars).containsKey(p));
        }
    }
}
