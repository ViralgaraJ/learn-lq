package com.viralgaraj.lms;

import org.junit.jupiter.api.Test;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BusinessZoneTest {

    @Test
    void defaultsToColomboAndAcceptsAConfiguredZone() {
        assertThat(LmsApplication.businessZone(null)).isEqualTo(ZoneId.of("Asia/Colombo"));
        assertThat(LmsApplication.businessZone("  ")).isEqualTo(ZoneId.of("Asia/Colombo"));
        assertThat(LmsApplication.businessZone("Europe/London")).isEqualTo(ZoneId.of("Europe/London"));
    }

    @Test
    void anInvalidZoneFailsInsteadOfFallingBackToGmt() {
        assertThatThrownBy(() -> LmsApplication.businessZone("Asia/Nowhere")).isInstanceOf(DateTimeException.class);
    }

    @Test
    void theDayTurnsAtMidnightInSriLankaNotAt0530() {
        // 00:30 on Oct 3 in Colombo is still Oct 2 in UTC.
        ZonedDateTime colomboJustAfterMidnight = ZonedDateTime.of(2026, 10, 3, 0, 30, 0, 0, LmsApplication.businessZone(null));
        assertThat(colomboJustAfterMidnight.toLocalDate()).isEqualTo(LocalDate.of(2026, 10, 3));
        assertThat(colomboJustAfterMidnight.withZoneSameInstant(ZoneId.of("UTC")).toLocalDate()).isEqualTo(LocalDate.of(2026, 10, 2));
    }
}
