package com.viralgaraj.lms.dto;

import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class SupportDtos {

    private SupportDtos() {
    }

    /** What employees and HR (and, if allowed, the sign-in page) see. Blank parts are null. */
    public record SupportContactView(
            String hotlinePhone,
            String hotlineHours,
            String supportEmail,
            String emailResponseTime,
            String note) {

        /** True when there is a phone or an email to contact. */
        public boolean available() {
            return hotlinePhone != null || supportEmail != null;
        }
    }

    /** The admin's view: the contact details plus where they're shown and who changed them last. */
    public record SupportContactSettings(
            SupportContactView contact,
            boolean showOnSignIn,
            Instant updatedAt,
            String updatedByName) {
    }

    /** Lengths here; the phone and email formats are checked in the service with clear messages. */
    public record UpdateSupportContactRequest(
            @Size(max = 32) String hotlinePhone,
            @Size(max = 120) String hotlineHours,
            @Size(max = 254) String supportEmail,
            @Size(max = 120) String emailResponseTime,
            @Size(max = 500) String note,
            boolean showOnSignIn) {
    }
}
