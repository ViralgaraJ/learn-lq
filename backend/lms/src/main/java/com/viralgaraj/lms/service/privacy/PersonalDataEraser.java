package com.viralgaraj.lms.service.privacy;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ConflictException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Permanent erasure. Deleting a user row already removes most of a person's data (progress, quiz
 * attempts, sessions, photo... cascade); this also clears the copies kept as text elsewhere: emails in
 * the outbox, and their name, email, IP and device in the activity log and seat records. What stays is
 * the fact that something happened ("Deleted user" did X), with nothing that identifies them.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PersonalDataEraser {

    /** How long nightly backups are kept: erased data is gone from all of them after this. */
    public static final Duration BACKUP_RETENTION = Duration.ofDays(14);
    public static final String DELETED_LABEL = "Deleted user";
    static final String REDACTED = "[deleted]";

    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock = Clock.systemUTC();

    public record CompanyErasure(String companyName, int peopleDeleted, Instant erasedAt, Instant goneFromBackupsBy) {
    }

    /**
     * Clears the copies of one person's details kept outside their own rows. The caller deletes the user
     * row itself in the same transaction (that cascades to the rest).
     */
    @Transactional
    public void eraseTraces(User user) {
        eraseTraces(user.getId(), user.getEmail(), user.getFullName());
    }

    void eraseTraces(UUID userId, String email, String fullName) {
        String mail = email == null ? "" : email;
        Map<String, Object> p = Map.of("uid", userId, "email", mail, "emailRe", regexLiteral(mail),
                "name", fullName == null ? "" : fullName, "deleted", DELETED_LABEL, "redacted", REDACTED);

        jdbc.update("delete from email_outbox where user_id = :uid or lower(recipient) = lower(:email)", p);

        // Their email address anywhere in the log (also e.g. listed in someone's import), any case.
        if (!mail.isBlank()) {
            jdbc.update("""
                    update audit_events set
                        summary = regexp_replace(summary, :emailRe, :redacted, 'gi'),
                        details = regexp_replace(details, :emailRe, :redacted, 'gi')
                    where strpos(lower(summary), lower(:email)) > 0
                       or strpos(lower(coalesce(details, '')), lower(:email)) > 0""", p);
        }
        // Their name, in entries about them or written by them.
        if (fullName != null && !fullName.isBlank()) {
            jdbc.update("""
                    update audit_events set
                        summary = replace(summary, :name, :redacted),
                        details = replace(details, :name, :redacted)
                    where actor_id = :uid or target_id = :uid or lower(actor_email) = lower(:email)""", p);
        }
        jdbc.update("""
                update audit_events set actor_name = :deleted, actor_email = :redacted, ip = null, device = null
                where actor_id = :uid or lower(actor_email) = lower(:email)""", p);
        jdbc.update("update audit_events set target_label = :deleted where target_id = :uid", p);

        jdbc.update("update seat_requests set requested_by_name = :deleted where requested_by = :uid", p);
        jdbc.update("update seat_requests set decided_by_name = :deleted where decided_by = :uid", p);
        jdbc.update("update company_seat_grants set granted_by_name = :deleted where granted_by = :uid", p);
    }

    /** {@code text} as a Postgres regular expression that matches it literally. */
    static String regexLiteral(String text) {
        return text.replaceAll("([\\\\.+*?^$()\\[\\]{}|])", "\\\\$1");
    }

    /**
     * Erases a company and everyone in it, for good: their accounts, progress, feedback, emails, the
     * company's HR activity log and settings. The admin must type the company's name to confirm. Not
     * allowed for the admin's own company or one with admin accounts. Series are shared by all
     * companies and stay; only this company's access to them goes.
     */
    @Transactional
    public CompanyErasure eraseCompany(UUID companyId, String confirmName, UUID actorCompanyId) {
        Map<String, Object> p = Map.of("cid", companyId);
        List<String> names = jdbc.queryForList("select name from companies where id = :cid", p, String.class);
        if (names.isEmpty()) {
            throw ResourceNotFoundException.of("Company", companyId);
        }
        String name = names.get(0);
        if (companyId.equals(actorCompanyId)) {
            throw new BadRequestException("You can't erase the company your own account belongs to.");
        }
        if (confirmName == null || !confirmName.trim().equals(name.trim())) {
            throw new BadRequestException("Type the company name exactly as shown to confirm.");
        }
        Integer admins = jdbc.queryForObject(
                "select count(*) from users where company_id = :cid and role = 'ADMIN'", p, Integer.class);
        if (admins != null && admins > 0) {
            throw new ConflictException(name + " has platform admin accounts, so it can't be erased.");
        }

        List<Map<String, Object>> people = jdbc.queryForList(
                "select id, email, full_name from users where company_id = :cid", p);
        for (Map<String, Object> person : people) {
            eraseTraces((UUID) person.get("id"), (String) person.get("email"), (String) person.get("full_name"));
        }
        jdbc.update("delete from audit_events where company_id = :cid", p);
        jdbc.update("delete from users where company_id = :cid", p);
        jdbc.update("delete from companies where id = :cid", p);

        Instant now = Instant.now(clock);
        log.info("Erased company {} and {} people", companyId, people.size());
        return new CompanyErasure(name, people.size(), now, now.plus(BACKUP_RETENTION));
    }
}
