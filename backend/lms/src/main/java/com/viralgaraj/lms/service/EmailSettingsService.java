package com.viralgaraj.lms.service;

import com.viralgaraj.lms.common.exception.BadRequestException;
import com.viralgaraj.lms.common.exception.ResourceNotFoundException;
import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.CompanyEmailSettings;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailSettingsResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.EmailTemplateDto;
import com.viralgaraj.lms.dto.EmailSettingsDtos.PreviewRequest;
import com.viralgaraj.lms.dto.EmailSettingsDtos.PreviewResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.TemplateInput;
import com.viralgaraj.lms.dto.EmailSettingsDtos.TestEmailResponse;
import com.viralgaraj.lms.dto.EmailSettingsDtos.UpdateEmailSettingsRequest;
import com.viralgaraj.lms.repository.CompanyEmailSettingsRepository;
import com.viralgaraj.lms.repository.CompanyRepository;
import com.viralgaraj.lms.security.AuthPrincipal;
import com.viralgaraj.lms.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * A company's automatic deadline-email settings: on/off switches, the reminder
 * window, and optional custom wording. HR manages their own company; ADMIN may
 * pick any company via {@code companyId}.
 */
@Service
@RequiredArgsConstructor
public class EmailSettingsService {

    private final CompanyEmailSettingsRepository settingsRepository;
    private final CompanyRepository companyRepository;
    private final EmailService emailService;

    // ── Read / write ─────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public EmailSettingsResponse get(UUID requestedCompanyId) {
        Company company = resolveCompany(requestedCompanyId);
        return toResponse(company, effective(company.getId()));
    }

    @Transactional
    public EmailSettingsResponse update(UUID requestedCompanyId, UpdateEmailSettingsRequest req) {
        Company company = resolveCompany(requestedCompanyId);
        CompanyEmailSettings s = settingsRepository.findById(company.getId())
                .orElseGet(() -> CompanyEmailSettings.defaults(company.getId()));

        s.setReminderEnabled(req.reminderEnabled());
        s.setReminderDaysBefore(req.reminderDaysBefore());
        s.setOverdueEmployeeEnabled(req.overdueEmployeeEnabled());
        s.setOverdueHrEnabled(req.overdueHrEnabled());

        s.setReminderSubject(custom(req.reminder(), true, DeadlineEmailType.REMINDER));
        s.setReminderBody(custom(req.reminder(), false, DeadlineEmailType.REMINDER));
        s.setOverdueSubject(custom(req.overdue(), true, DeadlineEmailType.OVERDUE_EMPLOYEE));
        s.setOverdueBody(custom(req.overdue(), false, DeadlineEmailType.OVERDUE_EMPLOYEE));
        s.setHrSubject(custom(req.hr(), true, DeadlineEmailType.OVERDUE_HR));
        s.setHrBody(custom(req.hr(), false, DeadlineEmailType.OVERDUE_HR));
        s.setUpdatedAt(Instant.now());

        return toResponse(company, settingsRepository.save(s));
    }

    /** Saved settings, or the defaults for a company that never customised anything. */
    @Transactional(readOnly = true)
    public CompanyEmailSettings effective(UUID companyId) {
        return settingsRepository.findById(companyId).orElseGet(() -> CompanyEmailSettings.defaults(companyId));
    }

    // ── Wording in effect ────────────────────────────────────────────────────

    public String subjectFor(CompanyEmailSettings s, DeadlineEmailType type) {
        String custom = switch (type) {
            case REMINDER -> s.getReminderSubject();
            case OVERDUE_EMPLOYEE -> s.getOverdueSubject();
            case OVERDUE_HR -> s.getHrSubject();
        };
        return custom != null ? custom : EmailTemplates.defaultSubject(type);
    }

    public String bodyFor(CompanyEmailSettings s, DeadlineEmailType type) {
        String custom = switch (type) {
            case REMINDER -> s.getReminderBody();
            case OVERDUE_EMPLOYEE -> s.getOverdueBody();
            case OVERDUE_HR -> s.getHrBody();
        };
        return custom != null ? custom : EmailTemplates.defaultBody(type);
    }

    /** Render one email using the company's wording and the given variables. */
    public EmailTemplates.Rendered render(CompanyEmailSettings s, DeadlineEmailType type, Map<String, String> vars) {
        return EmailTemplates.render(subjectFor(s, type), bodyFor(s, type), vars, ctaLabel(type), ctaUrl(type));
    }

    public String dashboardLink(DeadlineEmailType type) {
        return ctaUrl(type);
    }

    // ── Preview / test ───────────────────────────────────────────────────────

    /** Render with sample data, using unsaved editor text when supplied. */
    @Transactional(readOnly = true)
    public PreviewResponse preview(UUID requestedCompanyId, PreviewRequest req) {
        Company company = resolveCompany(requestedCompanyId);
        DeadlineEmailType type = parseType(req.type());
        return renderSample(company, type, req);
    }

    /** Send the sample email to the calling user's own address. */
    @Transactional(readOnly = true)
    public TestEmailResponse sendTest(UUID requestedCompanyId, PreviewRequest req) {
        Company company = resolveCompany(requestedCompanyId);
        DeadlineEmailType type = parseType(req.type());
        AuthPrincipal me = SecurityUtils.currentPrincipal();
        if (!emailService.isDeliveryEnabled()) {
            return new TestEmailResponse(false,
                    "Email delivery is turned off on this server (MAIL_ENABLED / SMTP not configured), so nothing was sent.");
        }
        PreviewResponse rendered = renderSample(company, type, req);
        boolean sent = emailService.sendHtml(me.email(), "[Test] " + rendered.subject(), rendered.html(),
                "test " + type.apiKey());
        return sent
                ? new TestEmailResponse(true, "Test email sent to " + me.email() + ".")
                : new TestEmailResponse(false, "The mail server rejected the message. Check the server logs.");
    }

    private PreviewResponse renderSample(Company company, DeadlineEmailType type, PreviewRequest req) {
        CompanyEmailSettings saved = effective(company.getId());
        String subject = notBlank(req.subject()) ? req.subject() : subjectFor(saved, type);
        String body = notBlank(req.body()) ? req.body() : bodyFor(saved, type);
        Map<String, String> vars = EmailTemplates.sampleVariables(type, company.getName(), ctaUrl(type));
        EmailTemplates.Rendered r = EmailTemplates.render(subject, body, vars, ctaLabel(type), ctaUrl(type));
        return new PreviewResponse(r.subject(), r.html());
    }

    // ── Internals ────────────────────────────────────────────────────────────

    private Company resolveCompany(UUID requested) {
        UUID id = SecurityUtils.resolveCompanyScope(requested);
        if (id == null) {
            throw new BadRequestException("companyId is required");
        }
        return companyRepository.findById(id).orElseThrow(() -> ResourceNotFoundException.of("Company", id));
    }

    private static DeadlineEmailType parseType(String key) {
        try {
            return DeadlineEmailType.fromApiKey(key);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException(ex.getMessage());
        }
    }

    private String ctaLabel(DeadlineEmailType type) {
        return type == DeadlineEmailType.OVERDUE_HR ? "Open HR dashboard" : "Open LearnIQ";
    }

    private String ctaUrl(DeadlineEmailType type) {
        return emailService.frontendUrl()
                + (type == DeadlineEmailType.OVERDUE_HR ? "/dashboard/hr/employees" : "/dashboard/employee");
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    /** Store null (= use built-in) when the text is blank or identical to the default. */
    private static String custom(TemplateInput in, boolean subject, DeadlineEmailType type) {
        if (in == null) {
            return null;
        }
        String value = subject ? in.subject() : in.body();
        if (value == null || value.isBlank()) {
            return null;
        }
        value = value.replace("\r\n", "\n").strip();
        String def = subject ? EmailTemplates.defaultSubject(type) : EmailTemplates.defaultBody(type);
        return value.equals(def.strip()) ? null : value;
    }

    private EmailSettingsResponse toResponse(Company company, CompanyEmailSettings s) {
        return new EmailSettingsResponse(
                company.getId().toString(),
                company.getName(),
                s.isReminderEnabled(),
                s.getReminderDaysBefore(),
                s.isOverdueEmployeeEnabled(),
                s.isOverdueHrEnabled(),
                template(s, DeadlineEmailType.REMINDER),
                template(s, DeadlineEmailType.OVERDUE_EMPLOYEE),
                template(s, DeadlineEmailType.OVERDUE_HR),
                emailService.isDeliveryEnabled());
    }

    private EmailTemplateDto template(CompanyEmailSettings s, DeadlineEmailType type) {
        boolean customized = switch (type) {
            case REMINDER -> s.getReminderSubject() != null || s.getReminderBody() != null;
            case OVERDUE_EMPLOYEE -> s.getOverdueSubject() != null || s.getOverdueBody() != null;
            case OVERDUE_HR -> s.getHrSubject() != null || s.getHrBody() != null;
        };
        return new EmailTemplateDto(subjectFor(s, type), bodyFor(s, type),
                EmailTemplates.defaultSubject(type), EmailTemplates.defaultBody(type),
                customized, EmailTemplates.placeholders(type));
    }
}
