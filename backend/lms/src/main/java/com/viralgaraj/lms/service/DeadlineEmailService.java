package com.viralgaraj.lms.service;

import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.CompanyEmailSettings;
import com.viralgaraj.lms.domain.Course;
import com.viralgaraj.lms.domain.EmailNotificationLog;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import com.viralgaraj.lms.dto.AlertDtos.AlertResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.RunSummary;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.repository.CourseRepository;
import com.viralgaraj.lms.repository.EmailNotificationLogRepository;
import com.viralgaraj.lms.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * The daily job behind the automatic deadline emails:
 * <ul>
 *   <li>REMINDER — to an employee whose current lesson is due within the company's
 *       "days before" window (sent once per lesson and deadline);</li>
 *   <li>OVERDUE_EMPLOYEE — to an employee whose current lesson is past its deadline
 *       (sent once per lesson and deadline);</li>
 *   <li>OVERDUE_HR — one digest per HR user listing employees who have newly become overdue.</li>
 * </ul>
 * An employee gets at most one reminder and one overdue email per run: when several
 * courses need attention, the most urgent lesson fills the company's template and the
 * others are listed below it.
 * <p>
 * Every lesson emailed about is written to {@code email_notification_log}, keyed by
 * (type, employee, lesson, deadline, recipient), so re-running the job (or a restart)
 * never emails about the same lesson twice. People whose email is turned off (demo /
 * test accounts) are skipped entirely. Delivery itself (retries, rate limit) is the
 * outbox's job.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DeadlineEmailService {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("EEE, d MMM yyyy", Locale.ENGLISH);
    private static final int MAX_DIGEST_LINES = 50;

    private final CompanyRepository companyRepository;
    private final UserRepository userRepository;
    private final CourseRepository courseRepository;
    private final AlertNotificationService alertService;
    private final EmailSettingsService settingsService;
    private final EmailNotificationLogRepository logRepository;
    private final EmailService emailService;

    /**
     * @param dryRun when true nothing is sent or recorded; the summary shows what would go out
     * @param onlyCompanyId restrict to one company, or null for every active company
     */
    @Transactional
    public RunSummary run(LocalDate today, boolean dryRun, UUID onlyCompanyId) {
        boolean delivery = emailService.isDeliveryEnabled();
        if (!delivery && !dryRun) {
            String msg = "Email delivery is off on this server (MAIL_ENABLED / SMTP not configured); skipped. Use a preview instead.";
            log.info("Deadline emails: {}", msg);
            return new RunSummary(false, false, 0, 0, 0, 0, 0, 0, 0, 0, msg);
        }

        List<Company> companies = onlyCompanyId != null
                ? companyRepository.findById(onlyCompanyId).stream().toList()
                : companyRepository.findAll().stream().filter(Company::isActive).toList();
        List<Course> courses = Course.publishedOnly(courseRepository.findAllByOrderByPhaseAsc());

        Counters c = new Counters();
        for (Company company : companies) {
            if (!company.isActive()) {
                continue;
            }
            try {
                processCompany(company, courses, today, dryRun, c);
                c.companies++;
            } catch (RuntimeException ex) {
                c.failed++;
                log.error("Deadline emails failed for company {}: {}", company.getName(), ex.getMessage(), ex);
            }
        }

        log.info("Deadline emails{}: companies={} reminders={} overdue={} hrDigests={} suppressed={} duplicatesSkipped={} failed={}",
                dryRun ? " (dry run)" : "", c.companies, c.reminders, c.overdueEmployee, c.hrDigests,
                c.suppressed, c.skippedDuplicates, c.failed);
        return new RunSummary(dryRun, delivery, c.companies, c.reminders, c.overdueEmployee, c.hrDigests,
                c.hrItems, c.skippedDuplicates, c.suppressed, c.failed, null);
    }

    private void processCompany(Company company, List<Course> courses, LocalDate today, boolean dryRun, Counters c) {
        CompanyEmailSettings settings = settingsService.effective(company.getId());
        if (!settings.isReminderEnabled() && !settings.isOverdueEmployeeEnabled() && !settings.isOverdueHrEnabled()) {
            return;
        }

        List<User> employees = userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(company.getId(), Role.EMPLOYEE)
                .stream().filter(u -> u.getStatus() == UserStatus.ACTIVE).toList();
        List<OverdueItem> overdueItems = new ArrayList<>();

        for (User employee : employees) {
            List<AlertResponse> alerts = alertService.alertsForEmployee(
                    employee, courses, today, settings.getReminderDaysBefore());
            List<Item> overdue = new ArrayList<>();
            List<Item> dueSoon = new ArrayList<>();
            for (AlertResponse a : alerts) {
                Item item = new Item(a, today.plusDays(a.daysUntilDeadline()));
                if ("overdue".equals(a.type())) {
                    overdue.add(item);
                    if (settings.isOverdueHrEnabled()) {
                        overdueItems.add(new OverdueItem(employee, a, item.deadline()));
                    }
                } else {
                    dueSoon.add(item);
                }
            }
            // Demo / test accounts never get email; HR still hears about them in the digest.
            if (employee.isEmailSuppressed()) {
                continue;
            }
            if (settings.isOverdueEmployeeEnabled()) {
                sendToEmployee(DeadlineEmailType.OVERDUE_EMPLOYEE, settings, company, employee, overdue, dryRun, c);
            }
            if (settings.isReminderEnabled()) {
                sendToEmployee(DeadlineEmailType.REMINDER, settings, company, employee, dueSoon, dryRun, c);
            }
        }

        if (!overdueItems.isEmpty()) {
            List<User> hrUsers = userRepository.findByCompany_IdAndRoleOrderByFullNameAsc(company.getId(), Role.HR)
                    .stream().filter(u -> u.getStatus() == UserStatus.ACTIVE && !u.isEmailSuppressed()).toList();
            for (User hr : hrUsers) {
                sendHrDigest(settings, company, hr, overdueItems, dryRun, c);
            }
        }
    }

    // ── Employee emails ───────────────────────────────────────────────────────

    /** One email covering every lesson of this type that hasn't been emailed about yet. */
    private void sendToEmployee(DeadlineEmailType type, CompanyEmailSettings settings, Company company, User employee,
                                List<Item> items, boolean dryRun, Counters c) {
        String to = employee.getEmail();
        List<Item> fresh = new ArrayList<>();
        for (Item item : items) {
            if (alreadySent(type, employee.getId(), item.alert().courseSlug(), item.alert().sectionPosition(),
                    item.deadline(), to)) {
                c.skippedDuplicates++;
            } else {
                fresh.add(item);
            }
        }
        if (fresh.isEmpty()) {
            return;
        }
        // Most urgent first: the template describes it, the rest are listed below.
        fresh.sort(Comparator.comparingInt((Item i) -> i.alert().daysUntilDeadline()));
        Item first = fresh.get(0);

        if (!dryRun) {
            Map<String, String> vars = employeeVars(company, employee, first.alert(), first.deadline());
            int d = first.alert().daysUntilDeadline();
            if (type == DeadlineEmailType.REMINDER) {
                vars.put("daysLeft", String.valueOf(d));
                vars.put("dueWhen", d <= 0 ? "today" : d == 1 ? "tomorrow" : "in " + d + " days");
            } else {
                vars.put("daysOverdue", plural(Math.max(1, -d), "day"));
            }
            List<String> more = fresh.subList(1, fresh.size()).stream().map(i -> describe(type, i)).toList();
            String heading = type == DeadlineEmailType.REMINDER ? "Also coming up" : "Also overdue";
            EmailTemplates.Rendered mail = settingsService.render(settings, type, vars, heading, more);
            EmailService.Outcome outcome = emailService.queue(to, mail.subject(), mail.html(), type.apiKey());
            // Suppressed (sandbox, reserved address) is final too: don't retry it every day.
            for (Item item : fresh) {
                record(type, company, employee, to, item.alert().courseSlug(), item.alert().sectionPosition(),
                        item.deadline());
            }
            if (outcome == EmailService.Outcome.SUPPRESSED) {
                c.suppressed++;
                return;
            }
        }
        if (type == DeadlineEmailType.REMINDER) {
            c.reminders++;
        } else {
            c.overdueEmployee++;
        }
    }

    private static String describe(DeadlineEmailType type, Item i) {
        int d = i.alert().daysUntilDeadline();
        String when = type == DeadlineEmailType.REMINDER
                ? (d <= 0 ? "due today" : d == 1 ? "due tomorrow" : "due in " + d + " days")
                : plural(Math.max(1, -d), "day") + " overdue";
        return i.alert().sectionTitle() + " — " + i.alert().courseTitle() + " (" + when + ", " + DATE.format(i.deadline()) + ")";
    }

    private Map<String, String> employeeVars(Company company, User employee, AlertResponse a, LocalDate deadline) {
        Map<String, String> vars = new LinkedHashMap<>();
        vars.put("employeeName", firstName(employee));
        vars.put("courseTitle", a.courseTitle());
        vars.put("lessonTitle", a.sectionTitle());
        vars.put("deadline", DATE.format(deadline));
        vars.put("companyName", company.getName());
        vars.put("dashboardLink", settingsService.dashboardLink(DeadlineEmailType.REMINDER));
        return vars;
    }

    // ── HR digest ────────────────────────────────────────────────────────────

    private void sendHrDigest(CompanyEmailSettings settings, Company company, User hr, List<OverdueItem> items,
                              boolean dryRun, Counters c) {
        List<OverdueItem> fresh = new ArrayList<>();
        for (OverdueItem item : items) {
            if (alreadySent(DeadlineEmailType.OVERDUE_HR, item.employee().getId(), item.alert().courseSlug(),
                    item.alert().sectionPosition(), item.deadline(), hr.getEmail())) {
                c.skippedDuplicates++;
            } else {
                fresh.add(item);
            }
        }
        if (fresh.isEmpty()) {
            return;
        }

        if (!dryRun) {
            Map<String, String> vars = new LinkedHashMap<>();
            vars.put("hrName", firstName(hr));
            vars.put("companyName", company.getName());
            vars.put("overdueCount", String.valueOf(fresh.size()));
            vars.put("overdueList", digestList(fresh));
            vars.put("dashboardLink", settingsService.dashboardLink(DeadlineEmailType.OVERDUE_HR));
            EmailTemplates.Rendered mail = settingsService.render(settings, DeadlineEmailType.OVERDUE_HR, vars);
            EmailService.Outcome outcome = emailService.queue(hr.getEmail(), mail.subject(), mail.html(), "hr digest");
            for (OverdueItem item : fresh) {
                record(DeadlineEmailType.OVERDUE_HR, company, item.employee(), hr.getEmail(),
                        item.alert().courseSlug(), item.alert().sectionPosition(), item.deadline());
            }
            if (outcome == EmailService.Outcome.SUPPRESSED) {
                c.suppressed++;
                return;
            }
        }
        c.hrDigests++;
        c.hrItems += fresh.size();
    }

    private String digestList(List<OverdueItem> items) {
        StringBuilder sb = new StringBuilder();
        int shown = Math.min(items.size(), MAX_DIGEST_LINES);
        for (int i = 0; i < shown; i++) {
            OverdueItem it = items.get(i);
            int days = Math.max(1, -it.alert().daysUntilDeadline());
            sb.append("• ").append(it.employee().getFullName()).append(" — ")
                    .append(it.alert().courseTitle()).append(" · ").append(it.alert().sectionTitle())
                    .append(" (").append(plural(days, "day")).append(" overdue)\n");
        }
        if (items.size() > shown) {
            sb.append("…and ").append(items.size() - shown).append(" more");
        }
        return sb.toString().stripTrailing();
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    private boolean alreadySent(DeadlineEmailType type, UUID employeeId, String courseSlug, int position,
                                LocalDate deadline, String recipient) {
        return logRepository.existsByTypeAndUserIdAndCourseSlugAndSectionPositionAndDeadlineAndRecipientIgnoreCase(
                type.name(), employeeId, courseSlug, position, deadline, recipient);
    }

    private void record(DeadlineEmailType type, Company company, User employee, String recipient,
                        String courseSlug, int position, LocalDate deadline) {
        logRepository.save(EmailNotificationLog.builder()
                .type(type.name()).companyId(company.getId()).userId(employee.getId()).recipient(recipient)
                .courseSlug(courseSlug).sectionPosition(position).deadline(deadline).build());
    }

    private static String firstName(User user) {
        String full = user.getFullName();
        return full == null || full.isBlank() ? "there" : full.trim().split("\\s+")[0];
    }

    private static String plural(int n, String unit) {
        return n + " " + unit + (n == 1 ? "" : "s");
    }

    private record Item(AlertResponse alert, LocalDate deadline) {
    }

    private record OverdueItem(User employee, AlertResponse alert, LocalDate deadline) {
    }

    private static final class Counters {
        int companies;
        int reminders;
        int overdueEmployee;
        int hrDigests;
        int hrItems;
        int skippedDuplicates;
        int suppressed;
        int failed;
    }
}
