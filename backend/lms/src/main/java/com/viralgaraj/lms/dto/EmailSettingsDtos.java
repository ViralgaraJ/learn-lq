package com.viralgaraj.lms.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Payloads for a company's automatic deadline-email settings. */
public final class EmailSettingsDtos {

    private EmailSettingsDtos() {
    }

    /** One editable email: the wording currently in effect plus the built-in default. */
    public record EmailTemplateDto(
            String subject,
            String body,
            String defaultSubject,
            String defaultBody,
            /** True when the company has replaced the built-in wording. */
            boolean customized,
            /** {{placeholders}} this email understands. */
            List<String> placeholders) {
    }

    public record EmailSettingsResponse(
            String companyId,
            String companyName,
            boolean reminderEnabled,
            int reminderDaysBefore,
            boolean overdueEmployeeEnabled,
            boolean overdueHrEnabled,
            EmailTemplateDto reminder,
            EmailTemplateDto overdue,
            EmailTemplateDto hr,
            /** False when the server can't actually send email (MAIL_ENABLED off / no SMTP). */
            boolean deliveryEnabled) {
    }

    public record TemplateInput(
            @Size(max = 200) String subject,
            @Size(max = 5000) String body) {
    }

    public record UpdateEmailSettingsRequest(
            boolean reminderEnabled,
            @Min(1) @Max(14) int reminderDaysBefore,
            boolean overdueEmployeeEnabled,
            boolean overdueHrEnabled,
            @Valid TemplateInput reminder,
            @Valid TemplateInput overdue,
            @Valid TemplateInput hr) {
    }

    /** {@code type} is "reminder" | "overdue" | "hr". Blank subject/body fall back to the saved wording. */
    public record PreviewRequest(
            @NotBlank String type,
            @Size(max = 200) String subject,
            @Size(max = 5000) String body) {
    }

    public record PreviewResponse(String subject, String html) {
    }

    public record TestEmailResponse(boolean sent, String message) {
    }

    public record RunSummary(
            boolean dryRun,
            boolean deliveryEnabled,
            int companies,
            int reminders,
            int overdueEmployee,
            int hrDigests,
            int hrItems,
            int skippedDuplicates,
            int failed,
            String message) {
    }
}
