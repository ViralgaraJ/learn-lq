package com.viralgaraj.lms.service.status;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;

/**
 * Uptime from the per-minute health samples: a minute with a sample was up, a minute without one
 * was down (the server, the app or the database was not working). Minutes inside announced
 * maintenance windows are left out entirely, as the SLA says. Pure, so it can be tested.
 */
public final class UptimeCalculator {

    private UptimeCalculator() {
    }

    /** A stretch of time left out of the uptime figures (announced maintenance). */
    public record Window(Instant start, Instant end) {
    }

    /** One calendar day: {@code percent} is null when there was no monitoring that day. */
    public record Day(LocalDate date, Double percent, long downMinutes, long countedMinutes) {
    }

    /** The days, oldest first, and the uptime over all of them (null without data). */
    public record Result(List<Day> days, Double percent) {
    }

    /**
     * @param lastDay         the newest day to report (today)
     * @param dayCount        how many days, ending with {@code lastDay}
     * @param monitoringStart the first sample ever recorded, or null if none
     * @param end             count minutes up to here (now, less the minute still being sampled)
     * @param samplesPerDay   samples recorded on each day (in {@code zone})
     * @param excluded        maintenance windows to leave out
     * @param samplesBetween  samples recorded in [from, to)
     */
    public static Result compute(LocalDate lastDay, int dayCount, ZoneId zone, Instant monitoringStart, Instant end,
                                 Map<LocalDate, Long> samplesPerDay, List<Window> excluded,
                                 BiFunction<Instant, Instant, Long> samplesBetween) {
        List<Window> windows = merge(excluded);
        List<Day> days = new ArrayList<>(dayCount);
        long counted = 0;
        long down = 0;
        for (LocalDate d = lastDay.minusDays(dayCount - 1L); !d.isAfter(lastDay); d = d.plusDays(1)) {
            Instant from = d.atStartOfDay(zone).toInstant();
            Instant to = d.plusDays(1).atStartOfDay(zone).toInstant();
            if (monitoringStart != null && monitoringStart.isAfter(from)) {
                from = monitoringStart;
            }
            if (end.isBefore(to)) {
                to = end;
            }
            if (monitoringStart == null || !from.isBefore(to)) {
                days.add(new Day(d, null, 0, 0));
                continue;
            }
            long total = minutes(from, to);
            long up = Math.min(samplesPerDay.getOrDefault(d, 0L), total);
            long excludedMinutes = 0;
            long excludedUp = 0;
            for (Window w : windows) {
                Instant os = w.start().isAfter(from) ? w.start() : from;
                Instant oe = w.end().isBefore(to) ? w.end() : to;
                if (os.isBefore(oe)) {
                    long m = minutes(os, oe);
                    excludedMinutes += m;
                    excludedUp += Math.min(samplesBetween.apply(os, oe), m);
                }
            }
            long expected = total - excludedMinutes;
            if (expected <= 0) {
                days.add(new Day(d, 100.0, 0, 0));
                continue;
            }
            long dayDown = Math.max(0, expected - Math.max(0, up - excludedUp));
            days.add(new Day(d, percent(expected, dayDown), dayDown, expected));
            counted += expected;
            down += dayDown;
        }
        return new Result(days, counted == 0 ? null : percent(counted, down));
    }

    /** Whole minutes between two instants. */
    static long minutes(Instant from, Instant to) {
        return Duration.between(from, to).toMinutes();
    }

    private static double percent(long expected, long down) {
        return Math.round(100_000.0 * (expected - down) / expected) / 1000.0;
    }

    /** Overlapping windows merged, so no minute is left out twice. */
    private static List<Window> merge(List<Window> windows) {
        List<Window> sorted = windows.stream().filter(w -> w.start().isBefore(w.end()))
                .sorted(Comparator.comparing(Window::start)).toList();
        List<Window> out = new ArrayList<>();
        for (Window w : sorted) {
            Window last = out.isEmpty() ? null : out.get(out.size() - 1);
            if (last != null && !w.start().isAfter(last.end())) {
                out.set(out.size() - 1, new Window(last.start(), w.end().isAfter(last.end()) ? w.end() : last.end()));
            } else {
                out.add(w);
            }
        }
        return out;
    }
}
