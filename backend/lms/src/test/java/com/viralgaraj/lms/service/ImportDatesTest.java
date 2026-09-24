package com.viralgaraj.lms.service;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ImportDatesTest {

    private static LocalDate parse(String raw, ImportDates.Order order) {
        ImportDates.Result r = ImportDates.parse(raw, order);
        assertThat(r.error()).as(raw).isNull();
        return r.date();
    }

    @Test
    void readsCommonSpreadsheetFormats() {
        LocalDate d = LocalDate.of(2025, 9, 15);
        for (String raw : List.of("2025-09-15", "2025/9/15", "2025.09.15", "15-Sep-2025", "15 Sep 2025",
                "15 September 2025", "Sep 15, 2025", "September 15, 2025", "15/09/2025", "9/15/2025",
                "2025-09-15T00:00:00", "2025-09-15 08:30", "45915")) {
            assertThat(parse(raw, ImportDates.Order.UNKNOWN)).as(raw).isEqualTo(d);
        }
        assertThat(parse("15/09/25", ImportDates.Order.UNKNOWN)).isEqualTo(d);
    }

    @Test
    void ambiguousDatesFollowTheFilesOrder() {
        assertThat(parse("03/04/2025", ImportDates.Order.DAY_FIRST)).isEqualTo(LocalDate.of(2025, 4, 3));
        assertThat(parse("03/04/2025", ImportDates.Order.MONTH_FIRST)).isEqualTo(LocalDate.of(2025, 3, 4));
        assertThat(parse("05/05/2025", ImportDates.Order.UNKNOWN)).isEqualTo(LocalDate.of(2025, 5, 5));
        assertThat(ImportDates.parse("03/04/2025", ImportDates.Order.UNKNOWN).error()).contains("Ambiguous");
    }

    @Test
    void detectsTheOrderFromUnambiguousRows() {
        assertThat(ImportDates.detectOrder(Arrays.asList("03/04/2025", "25/08/2025", null))).isEqualTo(ImportDates.Order.DAY_FIRST);
        assertThat(ImportDates.detectOrder(List.of("03/04/2025", "8/25/2025"))).isEqualTo(ImportDates.Order.MONTH_FIRST);
        assertThat(ImportDates.detectOrder(List.of("03/04/2025", "2025-01-01"))).isEqualTo(ImportDates.Order.UNKNOWN);
        assertThat(ImportDates.detectOrder(List.of("25/08/2025", "8/25/2025"))).isEqualTo(ImportDates.Order.CONFLICTING);
    }

    @Test
    void rejectsImpossibleAndImplausibleDates() {
        assertThat(ImportDates.parse("31/02/2025", ImportDates.Order.DAY_FIRST).error()).contains("Invalid");
        assertThat(ImportDates.parse("2025-13-01", ImportDates.Order.UNKNOWN).error()).contains("Invalid");
        assertThat(ImportDates.parse("1900-01-01", ImportDates.Order.UNKNOWN).error()).contains("looks wrong");
        assertThat(ImportDates.parse("not-a-date", ImportDates.Order.UNKNOWN).error()).contains("Unrecognised");
    }
}
