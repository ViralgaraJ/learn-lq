package com.viralgaraj.lms.service.status;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class UptimeCalculatorTest {

    private static final ZoneId ZONE = ZoneId.of("Asia/Colombo");
    private static final LocalDate DAY1 = LocalDate.of(2026, 12, 20);

    private static Instant at(LocalDate day, int hour, int minute) {
        return ZonedDateTime.of(day.atTime(hour, minute), ZONE).toInstant();
    }

    @Test
    void aDayWithASampleEveryMinuteIsFullyUp() {
        Instant start = at(DAY1, 0, 0);
        Instant end = at(DAY1.plusDays(1), 0, 0);
        UptimeCalculator.Result r = UptimeCalculator.compute(DAY1, 1, ZONE, start, end,
                Map.of(DAY1, 1440L), List.of(), (from, to) -> 0L);

        assertThat(r.days()).singleElement().satisfies(d -> {
            assertThat(d.date()).isEqualTo(DAY1);
            assertThat(d.percent()).isEqualTo(100.0);
            assertThat(d.downMinutes()).isZero();
        });
        assertThat(r.percent()).isEqualTo(100.0);
    }

    @Test
    void missingMinutesCountAsDown() {
        Instant start = at(DAY1, 0, 0);
        UptimeCalculator.Result r = UptimeCalculator.compute(DAY1, 1, ZONE, start, at(DAY1.plusDays(1), 0, 0),
                Map.of(DAY1, 1430L), List.of(), (from, to) -> 0L);

        assertThat(r.days().get(0).downMinutes()).isEqualTo(10);
        assertThat(r.days().get(0).percent()).isEqualTo(99.306);
    }

    @Test
    void daysBeforeMonitoringStartedHaveNoDataAndTheFirstDayCountsFromTheStart() {
        LocalDate day2 = DAY1.plusDays(1);
        Instant start = at(day2, 12, 0); // monitoring began at noon on day 2
        Instant end = at(day2.plusDays(1), 0, 0);
        UptimeCalculator.Result r = UptimeCalculator.compute(day2, 2, ZONE, start, end,
                Map.of(day2, 720L), List.of(), (from, to) -> 0L);

        assertThat(r.days()).extracting(UptimeCalculator.Day::date).containsExactly(DAY1, day2);
        assertThat(r.days().get(0).percent()).isNull();
        assertThat(r.days().get(1).percent()).isEqualTo(100.0);
        assertThat(r.percent()).isEqualTo(100.0);
    }

    @Test
    void todayOnlyCountsUpToNow() {
        Instant start = at(DAY1, 0, 0);
        Instant end = at(DAY1, 1, 0); // one hour into the day
        UptimeCalculator.Result r = UptimeCalculator.compute(DAY1, 1, ZONE, start, end,
                Map.of(DAY1, 54L), List.of(), (from, to) -> 0L);

        assertThat(r.days().get(0).downMinutes()).isEqualTo(6);
        assertThat(r.days().get(0).percent()).isEqualTo(90.0);
    }

    @Test
    void announcedMaintenanceIsLeftOutOfTheCalculation() {
        Instant start = at(DAY1, 0, 0);
        Instant end = at(DAY1.plusDays(1), 0, 0);
        UptimeCalculator.Window maintenance = new UptimeCalculator.Window(at(DAY1, 2, 0), at(DAY1, 3, 0));
        // Down for the whole maintenance hour (no samples) and 10 more minutes outside it.
        UptimeCalculator.Result r = UptimeCalculator.compute(DAY1, 1, ZONE, start, end,
                Map.of(DAY1, 1440L - 60 - 10), List.of(maintenance), (from, to) -> 0L);

        assertThat(r.days().get(0).downMinutes()).isEqualTo(10);
        assertThat(r.days().get(0).percent()).isEqualTo(99.275); // 1370 of 1380 counted minutes
    }

    @Test
    void samplesInsideMaintenanceAreNotDoubleCounted() {
        Instant start = at(DAY1, 0, 0);
        Instant end = at(DAY1.plusDays(1), 0, 0);
        UptimeCalculator.Window maintenance = new UptimeCalculator.Window(at(DAY1, 2, 0), at(DAY1, 3, 0));
        // The site stayed up during maintenance (60 samples in it) but was down 10 minutes elsewhere.
        UptimeCalculator.Result r = UptimeCalculator.compute(DAY1, 1, ZONE, start, end,
                Map.of(DAY1, 1430L), List.of(maintenance), (from, to) -> 60L);

        assertThat(r.days().get(0).downMinutes()).isEqualTo(10);
    }

    @Test
    void maintenanceSpanningMidnightIsSplitAcrossTheTwoDays() {
        LocalDate day2 = DAY1.plusDays(1);
        Instant start = at(DAY1, 0, 0);
        Instant end = at(day2.plusDays(1), 0, 0);
        UptimeCalculator.Window maintenance = new UptimeCalculator.Window(at(DAY1, 23, 30), at(day2, 0, 30));
        Map<LocalDate, Long> samples = new HashMap<>();
        samples.put(DAY1, 1410L);
        samples.put(day2, 1410L);
        UptimeCalculator.Result r = UptimeCalculator.compute(day2, 2, ZONE, start, end, samples,
                List.of(maintenance), (from, to) -> 0L);

        assertThat(r.days()).allSatisfy(d -> assertThat(d.downMinutes()).isZero());
        assertThat(r.percent()).isEqualTo(100.0);
    }

    @Test
    void noMonitoringYetMeansNoData() {
        UptimeCalculator.Result r = UptimeCalculator.compute(DAY1, 3, ZONE, null, at(DAY1, 10, 0),
                Map.of(), List.of(), (from, to) -> 0L);

        assertThat(r.days()).hasSize(3).allSatisfy(d -> assertThat(d.percent()).isNull());
        assertThat(r.percent()).isNull();
    }

    @Test
    void windowMinutesAreWholeMinutes() {
        assertThat(UptimeCalculator.minutes(Instant.EPOCH, Instant.EPOCH.plus(Duration.ofSeconds(150)))).isEqualTo(2);
    }
}
