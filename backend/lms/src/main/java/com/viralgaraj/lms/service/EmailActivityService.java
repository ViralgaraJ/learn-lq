package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.CompanyEmailSettings;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmailNotificationLog;
import com.viralgaraj.lms.domain.EmailOutbox;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.dto.EmailSettingsDtos.CompanyEmailRow;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailLogPage;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailLogRow;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailOverview;
import com.viralgaraj.lms.dto.EmailSettingsDtos.OutboxPage;
import com.viralgaraj.lms.dto.EmailSettingsDtos.OutboxRow;
import com.viralgaraj.lms.repository.CompanyEmailSettingsRepository;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.EmailNotificationLogRepository;
import com.viralgaraj.lms.repository.EmailOutboxRepository;
import com.viralgaraj.lms.repository.UserRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Admin view of the automatic deadline emails: is it running, and what has actually been sent. */
@Service
@RequiredArgsConstructor
public class EmailActivityService {

    private static final Set<String> TYPES = Set.of("REMINDER", "OVERDUE_EMPLOYEE", "OVERDUE_HR");

    private final EmailNotificationLogRepository logRepository;
    private final CompanyRepository companyRepository;
    private final CompanyEmailSettingsRepository settingsRepository;
    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final EmailService emailService;
    private final MailPolicy mailPolicy;
    private final DeadlineJobSettings jobSettings;
    private final EmailOutboxRepository outboxRepository;

    @Transactional(readOnly = true)
    public EmailOverview overview() {
        DeadlineJobSettings.State job = jobSettings.state();
        ZoneId zone = ZoneId.of(job.timezone());
        Instant now = Instant.now();
        Instant startOfToday = now.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant();
        Instant d7 = now.minusSeconds(7L * 86400);
        Instant d30 = now.minusSeconds(30L * 86400);

        Map<UUID, Integer> today = perCompany(logRepository.countsSince(startOfToday));
        Map<UUID, Integer> week = perCompany(logRepository.countsSince(d7));
        Map<UUID, Integer> month = perCompany(logRepository.countsSince(d30));
        Map<String, Integer> byType = new HashMap<>();
        for (Object[] r : logRepository.countsSince(d30)) {
            byType.merge((String) r[1], ((Long) r[2]).intValue(), Integer::sum);
        }
        Map<UUID, Instant> last = new HashMap<>();
        for (Object[] r : logRepository.lastSentPerCompany()) {
            last.put((UUID) r[0], (Instant) r[1]);
        }
        Map<UUID, CompanyEmailSettings> settings = settingsRepository.findAll().stream()
                .collect(Collectors.toMap(CompanyEmailSettings::getCompanyId, Function.identity()));

        List<CompanyEmailRow> rows = new ArrayList<>();
        for (Company c : companyRepository.findAll().stream()
                .sorted(Comparator.comparing(x -> x.getName().toLowerCase(Locale.ROOT))).toList()) {
            CompanyEmailSettings s = settings.getOrDefault(c.getId(), CompanyEmailSettings.defaults(c.getId()));
            boolean customized = notBlank(s.getReminderSubject()) || notBlank(s.getReminderBody())
                    || notBlank(s.getOverdueSubject()) || notBlank(s.getOverdueBody())
                    || notBlank(s.getHrSubject()) || notBlank(s.getHrBody());
            rows.add(new CompanyEmailRow(c.getId().toString(), c.getName(), c.isActive(),
                    s.isReminderEnabled(), s.getReminderDaysBefore(), s.isOverdueEmployeeEnabled(), s.isOverdueHrEnabled(),
                    customized, week.getOrDefault(c.getId(), 0), month.getOrDefault(c.getId(), 0), last.get(c.getId())));
        }

        MailPolicy.Mode mode = emailService.mode();
        return new EmailOverview(job.enabled(), job.hour(), job.lastRun(), job.timezone(), job.nextRunAt(),
                emailService.isDeliveryEnabled(), mode.name(),
                mode == MailPolicy.Mode.SANDBOX ? mailPolicy.sandboxAllowList() : List.of(),
                today.values().stream().mapToInt(Integer::intValue).sum(),
                week.values().stream().mapToInt(Integer::intValue).sum(),
                month.values().stream().mapToInt(Integer::intValue).sum(),
                byType.getOrDefault("REMINDER", 0), byType.getOrDefault("OVERDUE_EMPLOYEE", 0), byType.getOrDefault("OVERDUE_HR", 0),
                rows);
    }

    @Transactional(readOnly = true)
    public EmailLogPage log(UUID companyId, String type, int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        String wantedType = type != null && TYPES.contains(type) ? type : null;
        Specification<EmailNotificationLog> spec = (root, q, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (companyId != null) {
                p.add(cb.equal(root.get("companyId"), companyId));
            }
            if (wantedType != null) {
                p.add(cb.equal(root.get("type"), wantedType));
            }
            return cb.and(p.toArray(new Predicate[0]));
        };
        Page<EmailNotificationLog> result = logRepository.findAll(spec,
                PageRequest.of(Math.max(page, 0), safeSize, Sort.by(Sort.Direction.DESC, "sentAt")));

        Map<UUID, String> companies = companyRepository.findAll().stream()
                .collect(Collectors.toMap(Company::getId, Company::getName));
        Map<UUID, String> people = userRepository
                .findAllById(result.getContent().stream().map(EmailNotificationLog::getUserId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(User::getId, User::getFullName));
        Map<String, String> courses = courseRepository.findAll().stream()
                .collect(Collectors.toMap(Course::getSlug, Course::getTitle, (a, b) -> a));

        List<EmailLogRow> items = result.getContent().stream().map(l -> new EmailLogRow(
                l.getId().toString(), l.getType(), l.getCompanyId().toString(),
                companies.getOrDefault(l.getCompanyId(), "Unknown company"),
                people.getOrDefault(l.getUserId(), "Deleted user"), l.getRecipient(),
                l.getCourseSlug(), courses.getOrDefault(l.getCourseSlug(), l.getCourseSlug()),
                l.getSectionPosition(), l.getDeadline(), l.getSentAt())).toList();
        return new EmailLogPage(items, result.getNumber(), result.getSize(), result.getTotalElements());
    }

    /** Every email the platform sent or deliberately didn't, newest first. */
    @Transactional(readOnly = true)
    public OutboxPage outbox(String status, String q, int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        EmailOutbox.Status wanted = null;
        if (status != null && !status.isBlank()) {
            try {
                wanted = EmailOutbox.Status.valueOf(status.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ignored) {
                // Unknown filter: show everything.
            }
        }
        EmailOutbox.Status st = wanted;
        String needle = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT) + "%";
        Specification<EmailOutbox> spec = (root, query, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (st != null) {
                p.add(cb.equal(root.get("status"), st));
            }
            if (needle != null) {
                p.add(cb.or(cb.like(cb.lower(root.get("recipient")), needle),
                        cb.like(cb.lower(root.get("subject")), needle),
                        cb.like(cb.lower(root.get("kind")), needle)));
            }
            return cb.and(p.toArray(new Predicate[0]));
        };
        Page<EmailOutbox> result = outboxRepository.findAll(spec,
                PageRequest.of(Math.max(page, 0), safeSize, Sort.by(Sort.Direction.DESC, "createdAt")));
        Map<String, Long> last24h = new java.util.TreeMap<>();
        for (Object[] r : outboxRepository.countByStatusSince(Instant.now().minusSeconds(86400))) {
            last24h.put(r[0].toString(), (Long) r[1]);
        }
        List<OutboxRow> items = result.getContent().stream().map(o -> new OutboxRow(
                o.getId().toString(), o.getKind(), o.getRecipient(), o.getSubject(), o.getStatus().name(),
                o.getSuppressReason(), o.getAttempts(), o.getLastError(), o.getCreatedAt(), o.getSentAt(),
                o.getStatus() == EmailOutbox.Status.QUEUED ? o.getNextAttemptAt() : null,
                !o.isSensitive() && o.getHtml() != null
                        && o.getStatus() != EmailOutbox.Status.QUEUED && o.getStatus() != EmailOutbox.Status.SENDING))
                .toList();
        return new OutboxPage(items, result.getNumber(), result.getSize(), result.getTotalElements(), last24h);
    }

    private static Map<UUID, Integer> perCompany(List<Object[]> rows) {
        Map<UUID, Integer> out = new HashMap<>();
        for (Object[] r : rows) {
            out.merge((UUID) r[0], ((Long) r[2]).intValue(), Integer::sum);
        }
        return out;
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
