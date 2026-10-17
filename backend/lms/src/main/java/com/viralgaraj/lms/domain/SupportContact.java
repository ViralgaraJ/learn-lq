package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;

/** The single row (id = 1) with the support hotline and email employees and HR can contact. */
@Entity
@Table(name = "support_contact")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SupportContact {

    public static final short ID = 1;

    @Id
    @Builder.Default
    private short id = ID;

    @Column(name = "hotline_phone", length = 32)
    private String hotlinePhone;

    @Column(name = "hotline_hours", length = 120)
    private String hotlineHours;

    @Column(name = "support_email", length = 254)
    private String supportEmail;

    @Column(name = "email_response_time", length = 120)
    private String emailResponseTime;

    @Column(name = "note", length = 500)
    private String note;

    @Column(name = "show_on_sign_in", nullable = false)
    @Builder.Default
    private boolean showOnSignIn = true;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private User updatedBy;
}
