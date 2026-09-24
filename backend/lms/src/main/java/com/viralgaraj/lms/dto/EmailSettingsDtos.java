package com.viralgaraj.lms.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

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

    /** One company's automation state and recent volume, for the overview table. */
    public record CompanyEmailRow(
            String companyId,
            String companyName,
            boolean active,
            boolean reminderEnabled,
            int reminderDaysBefore,
            boolean overdueEmployeeEnabled,
            boolean overdueHrEnabled,
            /** True when any of the three emails uses custom wording. */
            boolean customized,
            int sent7d,
            int sent30d,
            Instant lastSentAt) {
    }

    /** Platform-wide health of the automatic deadline emails. */
    public record EmailOverview(
            /** Whether the daily job runs (set by the admin; DEADLINE_EMAILS_ENABLED until then). */
            boolean schedulerEnabled,
            /** Hour of day (0–23, platform timezone) the daily job runs. */
            int runHour,
            LocalDate lastRunDate,
            String timezone,
            /** Next scheduled run; null when the scheduler is off. */
            Instant nextRunAt,
            boolean deliveryEnabled,
            /** LIVE | SANDBOX | OFF */
            String mailMode,
            /** Sandbox only: the addresses / @domains that are actually emailed. */
            List<String> sandboxAllowList,
            int sentToday,
            int sent7d,
            int sent30d,
            int reminders30d,
            int overdue30d,
            int digests30d,
            List<CompanyEmailRow> companies) {
    }

    public record EmailLogRow(
            String id,
            /** REMINDER | OVERDUE_EMPLOYEE | OVERDUE_HR */
            String type,
            String companyId,
            String companyName,
            String employeeName,
            String recipient,
            String courseSlug,
            String courseTitle,
            int sectionPosition,
            LocalDate deadline,
            Instant sentAt) {
    }

    public record EmailLogPage(List<EmailLogRow> items, int page, int size, long total) {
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
            /** Recorded but not sent (sandbox mode, reserved address). */
            int suppressed,
            int failed,
            String message) {
    }

    /** Admin: switch the daily job on/off and choose its hour (platform timezone). */
    public record UpdateScheduleRequest(boolean enabled, @Min(0) @Max(23) int hour) {
    }

    /** One row of the outbox (every email the platform sent or deliberately didn't). */
    public record OutboxRow(
            String id,
            String kind,
            String recipient,
            String subject,
            /** QUEUED | SENDING | SENT | FAILED | SUPPRESSED */
            String status,
            String suppressReason,
            int attempts,
            String lastError,
            Instant createdAt,
            Instant sentAt,
            Instant nextAttemptAt,
            /** False for emails with one-time links (invites, resets) and ones still in flight. */
            boolean canResend) {
    }

    public record OutboxPage(List<OutboxRow> items, int page, int size, long total, Map<String, Long> last24h) {
    }
}
