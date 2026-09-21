package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/**
 * A company's deadline-email preferences. Absent row = defaults; a null
 * subject/body means "use the built-in template" for that email.
 */
@Entity
@Table(name = "company_email_settings")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CompanyEmailSettings {

    public static final int DEFAULT_REMINDER_DAYS = 2;

    @Id
    @Column(name = "company_id")
    private UUID companyId;

    @Column(name = "reminder_enabled", nullable = false)
    @Builder.Default
    private boolean reminderEnabled = true;

    @Column(name = "reminder_days_before", nullable = false)
    @Builder.Default
    private int reminderDaysBefore = DEFAULT_REMINDER_DAYS;

    @Column(name = "overdue_employee_enabled", nullable = false)
    @Builder.Default
    private boolean overdueEmployeeEnabled = true;

    @Column(name = "overdue_hr_enabled", nullable = false)
    @Builder.Default
    private boolean overdueHrEnabled = true;

    @Column(name = "reminder_subject")
    private String reminderSubject;

    @Column(name = "reminder_body", columnDefinition = "text")
    private String reminderBody;

    @Column(name = "overdue_subject")
    private String overdueSubject;

    @Column(name = "overdue_body", columnDefinition = "text")
    private String overdueBody;

    @Column(name = "hr_subject")
    private String hrSubject;

    @Column(name = "hr_body", columnDefinition = "text")
    private String hrBody;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    /** Defaults for a company that has never customised anything. */
    public static CompanyEmailSettings defaults(UUID companyId) {
        return CompanyEmailSettings.builder().companyId(companyId).build();
    }
}
