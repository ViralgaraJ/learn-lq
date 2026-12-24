package com.viralgaraj.lms.service.privacy;

import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Everything the platform keeps about a person (or a whole company), as files they can keep: the
 * answer to "give me my data" and the hand-over before a company's data is erased. Secrets are left
 * out: password and recovery-code hashes, two-factor secrets, sign-in tokens.
 */
@Service
@RequiredArgsConstructor
public class PersonalDataExporter {

    static final String ABOUT = "Everything the Spaize Trans learning platform keeps about you. Times are UTC. "
            + "Passwords, two-factor secrets and sign-in tokens are never included.";

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final Clock clock = Clock.systemUTC();

    /** One person's data, as pretty-printed JSON. */
    @Transactional(readOnly = true)
    public byte[] exportUserJson(UUID userId) {
        return toJson(exportUser(userId));
    }

    /** One person's data: an ordered map of sections. */
    @Transactional(readOnly = true)
    public Map<String, Object> exportUser(UUID userId) {
        Map<String, Object> p = Map.of("uid", userId);
        List<Map<String, Object>> account = rows("""
                select u.id, u.email, u.pending_email, u.full_name, u.role, u.status, c.name as company,
                       d.name as department, u.joined_at, u.last_login_at, u.created_at, u.updated_at,
                       (u.mfa_enabled_at is not null) as two_factor_on, u.email_suppressed as emails_switched_off
                from users u join companies c on c.id = u.company_id left join departments d on d.id = u.department_id
                where u.id = :uid""", p);
        if (account.isEmpty()) {
            throw ResourceNotFoundException.of("User", userId);
        }
        String email = (String) account.get(0).get("email");
        Map<String, Object> pe = Map.of("uid", userId, "email", email);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("about", ABOUT);
        out.put("exportedAt", Instant.now(clock).toString());
        out.put("account", account.get(0));
        out.put("profilePhoto", profilePhoto(userId));
        out.put("programmeSchedule", first(rows(
                "select program_start_date, updated_at from employee_schedules where user_id = :uid", p)));
        out.put("lessonProgress", rows("""
                select co.title as series, s.position as lesson, s.title as lesson_title, vp.status,
                       vp.watch_percentage, vp.furthest_position_seconds, vp.last_position_seconds,
                       vp.completed_at, vp.updated_at
                from video_progress vp join sections s on s.id = vp.section_id join courses co on co.id = s.course_id
                where vp.user_id = :uid order by co.title, s.position""", p));
        out.put("rewatchProgress", rows("""
                select co.title as series, s.position as lesson, s.title as lesson_title,
                       rp.furthest_position_seconds, rp.completed_at, rp.updated_at
                from review_progress rp join sections s on s.id = rp.section_id join courses co on co.id = s.course_id
                where rp.user_id = :uid order by co.title, s.position""", p));
        List<Map<String, Object>> quizzes = rows("""
                select co.title as series, q.title as quiz, qa.attempt_number, qa.score_pct, qa.passed,
                       qa.answers, qa.started_at, qa.completed_at
                from quiz_attempts qa join quizzes q on q.id = qa.quiz_id join courses co on co.id = q.course_id
                where qa.user_id = :uid order by qa.started_at""", p);
        quizzes.forEach(row -> row.computeIfPresent("answers", (k, v) -> parseJsonOrKeep(v)));
        out.put("quizAttempts", quizzes);
        out.put("feedback", rows("""
                select co.title as series, f.rating, f.content_rating, f.presenter_rating, f.relevance_rating,
                       f.would_recommend, f.comment, f.status, f.reply, f.replied_at, f.created_at, f.updated_at
                from series_feedback f join courses co on co.id = f.course_id
                where f.user_id = :uid order by f.created_at""", p));
        out.put("announcementsRead", rows("""
                select b.title, br.read_at from broadcast_reads br join broadcasts b on b.id = br.broadcast_id
                where br.user_id = :uid order by br.read_at""", p));
        out.put("signInSessions", rows("""
                select device_label, user_agent, ip, created_at, last_seen_at, expires_at, revoked_at, revoked_reason
                from user_sessions where user_id = :uid order by created_at""", p));
        out.put("signInEvents", rows("""
                select type, ip, device_label, detail, created_at from session_events
                where user_id = :uid order by created_at""", p));
        out.put("linkedSignInAccounts", rows(
                "select provider, provider_account_id, created_at from oauth_accounts where user_id = :uid", p));
        out.put("emailsSent", rows("""
                select kind, subject, status, created_at, sent_at from email_outbox
                where user_id = :uid or lower(recipient) = lower(:email) order by created_at""", pe));
        out.put("reminderEmails", rows("""
                select type, course_slug as series, section_position as lesson, deadline, sent_at
                from email_notification_log where user_id = :uid order by sent_at""", p));
        out.put("activityLog", rows("""
                select occurred_at, action, summary, details, ip, device from audit_events
                where actor_id = :uid or target_id = :uid
                   or strpos(lower(summary), lower(:email)) > 0 or strpos(lower(coalesce(details, '')), lower(:email)) > 0
                order by occurred_at""", pe));
        return out;
    }

    /**
     * A whole company as a ZIP: the company's own settings and records, a people.csv overview and one
     * JSON file per person (the same file they would get themselves).
     */
    @Transactional(readOnly = true)
    public byte[] exportCompanyZip(UUID companyId) {
        Map<String, Object> p = Map.of("cid", companyId);
        List<Map<String, Object>> company = rows(
                "select id, name, domain, is_active, employee_limit, created_at from companies where id = :cid", p);
        if (company.isEmpty()) {
            throw ResourceNotFoundException.of("Company", companyId);
        }
        Map<String, Object> companyFile = new LinkedHashMap<>();
        companyFile.put("exportedAt", Instant.now(clock).toString());
        companyFile.put("company", company.get(0));
        companyFile.put("departments", rows(
                "select name, created_at from departments where company_id = :cid order by name", p));
        companyFile.put("seriesAccess", rows("""
                select co.title as series, cc.assigned_at from company_courses cc join courses co on co.id = cc.course_id
                where cc.company_id = :cid order by co.title""", p));
        companyFile.put("seatRequests", rows("""
                select package_name, seats, price_label, note, status, requested_by_name, decided_by_name, decided_at,
                       decision_note, created_at from seat_requests where company_id = :cid order by created_at""", p));
        companyFile.put("seatGrants", rows("""
                select package_name, seats, note, granted_by_name, created_at from company_seat_grants
                where company_id = :cid order by created_at""", p));
        companyFile.put("emailSettings", first(rows(
                "select * from company_email_settings where company_id = :cid", p)));
        companyFile.put("announcements", rows("""
                select title, message, audience, sent_at from broadcasts where company_id = :cid order by sent_at""", p));
        companyFile.put("hrActivityLog", rows("""
                select occurred_at, actor_name, actor_email, action, target_label, summary, details, ip, device
                from audit_events where company_id = :cid order by occurred_at""", p));

        List<Map<String, Object>> people = rows("""
                select u.id, u.email, u.full_name, u.role, u.status, d.name as department, u.joined_at, u.last_login_at,
                       (select count(*) from video_progress vp where vp.user_id = u.id and vp.completed_at is not null)
                           as lessons_completed,
                       (select count(distinct qa.quiz_id) from quiz_attempts qa where qa.user_id = u.id and qa.passed)
                           as quizzes_passed
                from users u left join departments d on d.id = u.department_id
                where u.company_id = :cid order by u.role, lower(u.email)""", p);

        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            put(zip, "README.txt", readme(String.valueOf(company.get(0).get("name")), people.size()).getBytes(StandardCharsets.UTF_8));
            put(zip, "company.json", toJson(companyFile));
            put(zip, "people.csv", peopleCsv(people).getBytes(StandardCharsets.UTF_8));
            Set<String> used = new HashSet<>();
            for (Map<String, Object> person : people) {
                UUID id = UUID.fromString(String.valueOf(person.get("id")));
                put(zip, "people/" + uniqueFileName(String.valueOf(person.get("email")), used) + ".json",
                        toJson(exportUser(id)));
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    // ── Helpers ─────────────────────────────────────────────────────────────

    private Map<String, Object> profilePhoto(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "select content_type, data, updated_at from profile_photos where user_id = :uid", Map.of("uid", userId));
        if (rows.isEmpty()) {
            return null;
        }
        Map<String, Object> row = rows.get(0);
        Map<String, Object> photo = new LinkedHashMap<>();
        photo.put("contentType", row.get("content_type"));
        photo.put("updatedAt", plain(row.get("updated_at")));
        if (row.get("data") instanceof byte[] data) {
            photo.put("dataUrl", "data:" + row.get("content_type") + ";base64," + Base64.getEncoder().encodeToString(data));
        }
        return photo;
    }

    private List<Map<String, Object>> rows(String sql, Map<String, ?> params) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList(sql, params)) {
            Map<String, Object> clean = new LinkedHashMap<>();
            row.forEach((k, v) -> clean.put(camel(k), plain(v)));
            out.add(clean);
        }
        return out;
    }

    private static Map<String, Object> first(List<Map<String, Object>> rows) {
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** Database values as plain JSON values: times as ISO text, ids as text. */
    static Object plain(Object v) {
        if (v instanceof Timestamp t) {
            return t.toInstant().toString();
        }
        if (v instanceof OffsetDateTime o) {
            return o.toInstant().toString();
        }
        if (v instanceof java.sql.Date d) {
            return d.toLocalDate().toString();
        }
        if (v instanceof UUID || v instanceof java.time.temporal.Temporal) {
            return v.toString();
        }
        if (v instanceof BigDecimal b) {
            if (b.stripTrailingZeros().scale() > 0) {
                return b.doubleValue();
            }
            return b.longValue();
        }
        if (v instanceof byte[]) {
            return null;
        }
        return v;
    }

    static String camel(String column) {
        StringBuilder sb = new StringBuilder();
        boolean up = false;
        for (char c : column.toCharArray()) {
            if (c == '_') {
                up = true;
            } else {
                sb.append(up ? Character.toUpperCase(c) : c);
                up = false;
            }
        }
        return sb.toString();
    }

    private Object parseJsonOrKeep(Object v) {
        if (v instanceof String s && !s.isBlank()) {
            try {
                return objectMapper.readTree(s);
            } catch (JacksonException e) {
                return s;
            }
        }
        return v;
    }

    private byte[] toJson(Object value) {
        return objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(value);
    }

    private static void put(ZipOutputStream zip, String name, byte[] content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content);
        zip.closeEntry();
    }

    /** A safe, unique file name from an email address. */
    static String uniqueFileName(String email, Set<String> used) {
        String base = email.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9@._+-]", "_");
        if (base.isBlank() || base.startsWith(".")) {
            base = "person" + base;
        }
        String name = base;
        for (int i = 2; !used.add(name); i++) {
            name = base + "-" + i;
        }
        return name;
    }

    static String peopleCsv(List<Map<String, Object>> people) {
        StringBuilder csv = new StringBuilder("\uFEFFEmail,Name,Role,Status,Department,Joined,Last sign-in,Lessons completed,Quizzes passed\r\n");
        for (Map<String, Object> r : people) {
            csv.append(String.join(",",
                    cell(r.get("email")), cell(r.get("fullName")), cell(r.get("role")), cell(r.get("status")),
                    cell(r.get("department")), cell(r.get("joinedAt")), cell(r.get("lastLoginAt")),
                    cell(r.get("lessonsCompleted")), cell(r.get("quizzesPassed")))).append("\r\n");
        }
        return csv.toString();
    }

    /** CSV-escaped, and neutralised against spreadsheet formula injection. */
    static String cell(Object value) {
        if (value == null) {
            return "";
        }
        String v = value.toString();
        if (!v.isEmpty() && "=+-@\t\r".indexOf(v.charAt(0)) >= 0) {
            v = "'" + v;
        }
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }

    private static String readme(String companyName, int people) {
        return """
                Data export: %s
                Made %s (UTC) from the Spaize Trans learning platform.

                company.json    The company's settings and records: departments, series access, seat requests
                                and grants, email settings, announcements, and the HR activity log.
                people.csv      One line per person (%d people), with a short progress summary.
                people/*.json   Everything kept about each person: account, progress, quiz answers, feedback,
                                sign-in history and emails sent. Passwords, two-factor secrets and sign-in
                                tokens are never included.

                Lesson videos and series content belong to the platform and aren't part of this export.
                """.formatted(companyName, Instant.now().toString(), people);
    }
}
