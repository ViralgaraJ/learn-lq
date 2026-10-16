package com.viralgaraj.lms.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Default wording for the deadline emails and the renderer that fills in
 * {@code {{placeholders}}}.
 *
 * <p>HR edits plain text, never HTML. Values are HTML-escaped before they are
 * substituted, line breaks become {@code <br>}, bare URLs become links, and the
 * result is placed inside a fixed Spaize Trans layout — so a custom template cannot
 * inject markup or scripts into an email sent under the platform's name.
 */
public final class EmailTemplates {

    private EmailTemplates() {
    }

    public static final int MAX_SUBJECT = 200;
    public static final int MAX_BODY = 5000;

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{\\{\\s*(\\w+)\\s*}}");
    private static final Pattern URL = Pattern.compile("https?://[^\\s<]+");

    // ── Defaults ─────────────────────────────────────────────────────────────

    public static String defaultSubject(DeadlineEmailType type) {
        return switch (type) {
            case REMINDER -> "Reminder: {{lessonTitle}} is due {{dueWhen}}";
            case OVERDUE_EMPLOYEE -> "Action needed: {{lessonTitle}} is overdue";
            case OVERDUE_HR -> "{{overdueCount}} newly overdue at {{companyName}}";
        };
    }

    public static String defaultBody(DeadlineEmailType type) {
        return switch (type) {
            case REMINDER -> """
                    Hi {{employeeName}},

                    A quick reminder that "{{lessonTitle}}" in {{courseTitle}} is due {{dueWhen}} ({{deadline}}).

                    Please take a few minutes to complete it so you stay on track.

                    Thanks,
                    {{companyName}} Learning Team""";
            case OVERDUE_EMPLOYEE -> """
                    Hi {{employeeName}},

                    "{{lessonTitle}}" in {{courseTitle}} was due on {{deadline}} and is now {{daysOverdue}} overdue.

                    Please complete it as soon as you can. If you're stuck, reach out to your HR contact.

                    Thanks,
                    {{companyName}} Learning Team""";
            case OVERDUE_HR -> """
                    Hi {{hrName}},

                    These employees have newly become overdue:

                    {{overdueList}}

                    You can review everyone's progress from the HR dashboard.

                    Spaize Trans""";
        };
    }

    /** Placeholders each email type understands (shown to HR as insertable chips). */
    public static java.util.List<String> placeholders(DeadlineEmailType type) {
        return switch (type) {
            case REMINDER -> java.util.List.of("employeeName", "courseTitle", "lessonTitle", "deadline",
                    "dueWhen", "daysLeft", "companyName", "dashboardLink");
            case OVERDUE_EMPLOYEE -> java.util.List.of("employeeName", "courseTitle", "lessonTitle", "deadline",
                    "daysOverdue", "companyName", "dashboardLink");
            case OVERDUE_HR -> java.util.List.of("hrName", "companyName", "overdueCount", "overdueList",
                    "dashboardLink");
        };
    }

    /** Realistic sample values for previews and test emails. */
    public static Map<String, String> sampleVariables(DeadlineEmailType type, String companyName, String dashboardLink) {
        Map<String, String> v = new LinkedHashMap<>();
        v.put("companyName", companyName);
        v.put("dashboardLink", dashboardLink);
        switch (type) {
            case REMINDER -> {
                v.put("employeeName", "Alex");
                v.put("courseTitle", "Cybersecurity Essentials");
                v.put("lessonTitle", "Spotting phishing emails");
                v.put("deadline", "Fri, 26 Sep 2026");
                v.put("dueWhen", "in 2 days");
                v.put("daysLeft", "2");
            }
            case OVERDUE_EMPLOYEE -> {
                v.put("employeeName", "Alex");
                v.put("courseTitle", "Cybersecurity Essentials");
                v.put("lessonTitle", "Spotting phishing emails");
                v.put("deadline", "Wed, 24 Sep 2026");
                v.put("daysOverdue", "2 days");
            }
            case OVERDUE_HR -> {
                v.put("hrName", "Sam");
                v.put("overdueCount", "2");
                v.put("overdueList", "• Alex Perera — Cybersecurity Essentials · Spotting phishing emails (2 days overdue)\n"
                        + "• Nadee Silva — Data Privacy · Handling personal data (1 day overdue)");
            }
        }
        return v;
    }

    // ── Rendering ────────────────────────────────────────────────────────────

    public record Rendered(String subject, String html) {
    }

    /** Fill in a template and wrap it in the Spaize Trans layout. {@code ctaLabel} null = no button. */
    public static Rendered render(String subjectTemplate, String bodyTemplate, Map<String, String> vars,
                                  String ctaLabel, String ctaUrl) {
        return render(subjectTemplate, bodyTemplate, vars, ctaLabel, ctaUrl, null, List.of());
    }

    /**
     * As above, for a bundled email: the template describes the most urgent item and
     * {@code moreLines} (plain text, escaped here) lists the others under {@code moreHeading};
     * the subject gets a "(+N more)" suffix.
     */
    public static Rendered render(String subjectTemplate, String bodyTemplate, Map<String, String> vars,
                                  String ctaLabel, String ctaUrl, String moreHeading, List<String> moreLines) {
        String subject = substitute(subjectTemplate, vars, false).replaceAll("[\\r\\n]+", " ").trim();
        if (!moreLines.isEmpty()) {
            subject = subject + " (+" + moreLines.size() + " more)";
        }
        if (subject.length() > MAX_SUBJECT) {
            subject = subject.substring(0, MAX_SUBJECT);
        }
        String body = substitute(bodyTemplate, vars, true);
        String html = linkify(body).replace("\r\n", "\n").replace("\n", "<br>");
        if (!moreLines.isEmpty()) {
            StringBuilder more = new StringBuilder(
                    "<div style=\"margin-top:20px;padding:14px 16px;border-radius:8px;background:#f1f5f9\">")
                    .append("<div style=\"font-weight:700;margin-bottom:6px\">").append(escapeHtml(moreHeading))
                    .append("</div>");
            for (String line : moreLines) {
                more.append("<div>• ").append(escapeHtml(line)).append("</div>");
            }
            html = html + more.append("</div>");
        }
        return new Rendered(subject, layout(html, ctaLabel, ctaUrl));
    }

    private static String substitute(String template, Map<String, String> vars, boolean escape) {
        String source = escape ? escapeHtml(template) : template;
        Matcher m = PLACEHOLDER.matcher(source);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String value = vars.get(m.group(1));
            // Unknown placeholders stay visible so HR notices a typo in the preview.
            String replacement = value == null ? m.group() : (escape ? escapeHtml(value) : value);
            m.appendReplacement(out, Matcher.quoteReplacement(replacement));
        }
        m.appendTail(out);
        return out.toString();
    }

    private static String linkify(String escapedHtml) {
        Matcher m = URL.matcher(escapedHtml);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String url = m.group();
            m.appendReplacement(out, Matcher.quoteReplacement(
                    "<a href=\"" + url + "\" style=\"color:#1B2A4A\">" + url + "</a>"));
        }
        m.appendTail(out);
        return out.toString();
    }

    /** An admin broadcast as an email: escaped title/message, line breaks kept, link back to the app. */
    public static Rendered broadcast(String title, String message, String sender, String link) {
        String body = "<h2 style=\"margin:0 0 12px;color:#1f2933\">" + escapeHtml(title) + "</h2>"
                + "<p style=\"margin:0\">" + linkify(escapeHtml(message)).replace("\n", "<br>") + "</p>"
                + "<p style=\"color:#697786;font-size:13px;margin-top:20px\">Sent by " + escapeHtml(sender) + "</p>";
        return new Rendered("[Spaize Trans] " + title.replaceAll("[\r\n]+", " "), layout(body, "Open Spaize Trans", link));
    }

    /** An admin's reply to an employee's series feedback. */
    public static Rendered feedbackReply(String employeeName, String seriesTitle, String reply, String adminName,
                                         String link) {
        String first = employeeName == null || employeeName.isBlank() ? "there" : employeeName.trim().split("\\s+")[0];
        String body = "<h2 style=\"margin:0 0 12px;color:#1f2933\">You have a reply to your feedback</h2>"
                + "<p style=\"margin:0 0 14px\">Hi " + escapeHtml(first) + ", thank you for your feedback on <b>"
                + escapeHtml(seriesTitle) + "</b>. Here is the reply:</p>"
                + "<div style=\"border-left:3px solid #C98A2B;background:#f7f5ef;padding:12px 16px;border-radius:6px\">"
                + linkify(escapeHtml(reply)).replace("\n", "<br>") + "</div>"
                + "<p style=\"color:#697786;font-size:13px;margin-top:14px\">— " + escapeHtml(adminName) + "</p>";
        return new Rendered("Reply to your feedback on " + seriesTitle.replaceAll("[\r\n]+", " "),
                layout(body, "View your feedback", link));
    }

    /** Admins: a company's HR asked for more employee seats. */
    public static Rendered seatRequested(String companyName, String hrName, String packageName, int seats,
                                         String priceLabel, String note, long used, long limit, String link) {
        String body = "<h2 style=\"margin:0 0 12px;color:#1f2933\">More employee seats requested</h2>"
                + "<p style=\"margin:0 0 12px\"><b>" + escapeHtml(hrName) + "</b> from <b>" + escapeHtml(companyName)
                + "</b> asked for the <b>" + escapeHtml(packageName) + "</b> package (+" + seats + " employees"
                + (priceLabel == null || priceLabel.isBlank() ? "" : ", " + escapeHtml(priceLabel)) + ").</p>"
                + "<p style=\"margin:0 0 12px;color:#697786\">They are using " + used + " of " + limit + " seats.</p>"
                + (note == null || note.isBlank() ? "" : "<div style=\"border-left:3px solid #C98A2B;background:#f7f5ef;"
                + "padding:10px 14px;border-radius:6px\">" + escapeHtml(note).replace("\n", "<br>") + "</div>");
        return new Rendered("Seat request from " + companyName.replaceAll("[\r\n]+", " "),
                layout(body, "Review the request", link));
    }

    /** HR: an admin approved or rejected their seat request. */
    public static Rendered seatDecision(String hrName, String packageName, int seats, boolean approved, String note,
                                        long newLimit, String link) {
        String first = hrName == null || hrName.isBlank() ? "there" : hrName.trim().split("\\s+")[0];
        String body = "<h2 style=\"margin:0 0 12px;color:#1f2933\">"
                + (approved ? "Your seat request was approved" : "Your seat request was declined") + "</h2>"
                + "<p style=\"margin:0 0 12px\">Hi " + escapeHtml(first) + ", "
                + (approved
                    ? "the <b>" + escapeHtml(packageName) + "</b> package (+" + seats + " employees) was added. "
                        + "Your company can now have up to <b>" + newLimit + "</b> employees."
                    : "your request for the <b>" + escapeHtml(packageName) + "</b> package wasn't approved.")
                + "</p>"
                + (note == null || note.isBlank() ? "" : "<div style=\"border-left:3px solid #C98A2B;background:#f7f5ef;"
                + "padding:10px 14px;border-radius:6px\">" + escapeHtml(note).replace("\n", "<br>") + "</div>");
        return new Rendered(approved ? "More employee seats added" : "Seat request declined",
                layout(body, "Open Employees", link));
    }

    public static String escapeHtml(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&#39;");
    }

    private static String layout(String bodyHtml, String ctaLabel, String ctaUrl) {
        String button = ctaLabel == null ? "" : """
                <p style="margin:28px 0">
                  <a href="%s" style="background:#1B2A4A;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">%s</a>
                </p>
                """.formatted(escapeHtml(ctaUrl), escapeHtml(ctaLabel));
        return """
                <div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2933;line-height:1.55">
                  <div style="font-size:18px;font-weight:800;letter-spacing:2px;margin-bottom:18px"><span style="color:#1B2A4A">SPAIZE</span> <span style="color:#C98A2B">TRANS</span></div>
                  <div style="font-size:14.5px">%s</div>
                  %s
                  <p style="color:#697786;font-size:12px;margin-top:32px">You're receiving this automatic message from Spaize Trans.</p>
                </div>
                """.formatted(bodyHtml, button);
    }
}
